"""Verify an expand/backfill/contract rollout on disposable PostgreSQL 17.6."""
import os
import secrets
import subprocess
import sys
import time

IMAGE = "postgres:17.6"
NAME = "training-schema-" + secrets.token_hex(8)
OWNER = "training_schema"
ENGINE = "npipe:////./pipe/docker_engine" if os.name == "nt" else "unix:///var/run/docker.sock"
LABEL = "org.training.fixture=" + NAME


def docker(*args, input_text=None, timeout=30, env=None):
    return subprocess.run(
        ["docker", "--host", ENGINE, *args], input=input_text, capture_output=True, text=True, env=env,
        encoding="utf-8", timeout=timeout, check=False,
    )


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(*args, input_text=None, timeout=30, env=None):
    result = docker(*args, input_text=input_text, timeout=timeout, env=env)
    require(result.returncode == 0, f"Docker command failed: {result.stderr.strip()}")
    return result.stdout.strip()


def query(sql, error=None, timeout=30):
    result = docker(
        "exec", "-i", NAME, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
        "-U", OWNER, "-d", OWNER, input_text="\\set VERBOSITY verbose\n" + sql + "\n", timeout=timeout,
    )
    if error is not None:
        require(result.returncode != 0 and f"ERROR:  {error}:" in result.stderr, result.stderr)
        return ""
    require(result.returncode == 0, result.stderr)
    return result.stdout.strip()


def session(application):
    return subprocess.Popen(
        ["docker", "--host", ENGINE, "exec", "-i", "-e", f"PGAPPNAME={application}",
         NAME, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", OWNER, "-d", OWNER],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        text=True, encoding="utf-8",
    )


def send(process, sql):
    process.stdin.write(sql + "\n")
    process.stdin.flush()


def wait_for(sql, message, seconds):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        remaining = deadline - time.monotonic()
        if remaining > 0 and query(sql, timeout=remaining) == "t":
            return
        time.sleep(0.1)
    raise RuntimeError(message)


def holds_read_lock():
    return """
        SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity a JOIN pg_locks l ON l.pid=a.pid
          WHERE a.application_name='lock_holder' AND a.state='idle in transaction'
            AND l.relation='migration_queue'::regclass AND l.mode='AccessShareLock' AND l.granted
        );
    """


def blocked_by(waiter, blocker, mode):
    # These literals are fixed lab names and lock modes, never external input.
    return f"""
        SELECT EXISTS (
          SELECT 1
          FROM pg_stat_activity w JOIN pg_locks l ON l.pid=w.pid
          JOIN pg_stat_activity b ON b.pid=ANY(pg_blocking_pids(w.pid))
          WHERE w.application_name='{waiter}' AND b.application_name='{blocker}'
            AND l.relation='migration_queue'::regclass AND l.mode='{mode}' AND NOT l.granted
        );
    """


def lock_budget():
    query("CREATE TABLE migration_queue (id integer PRIMARY KEY); INSERT INTO migration_queue VALUES (7);")
    clients = []
    holder = session("lock_holder")
    clients.append(holder)
    try:
        send(holder, "BEGIN; SELECT id FROM migration_queue;")
        wait_for(holds_read_lock(), "Initial reader does not own the expected lock", 8)
        ddl = session("lock_migrator")
        clients.append(ddl)
        send(ddl, """\\set VERBOSITY verbose
BEGIN; SET LOCAL lock_timeout='8s'; SET LOCAL statement_timeout='12s';
ALTER TABLE migration_queue ADD COLUMN delivery_zone text; COMMIT;""")
        wait_for(blocked_by("lock_migrator", "lock_holder", "AccessExclusiveLock"),
                 "No exclusive DDL wait on the initial reader", 3)

        reader = session("lock_later_reader")
        clients.append(reader)
        send(reader, "SET statement_timeout='12s'; SELECT id FROM migration_queue;")
        wait_for(blocked_by("lock_later_reader", "lock_migrator", "AccessShareLock"),
                 "Later reader was not observed behind queued DDL", 3)

        _, error = ddl.communicate(timeout=12)
        require(ddl.returncode != 0 and "ERROR:  55P03:" in error and "lock timeout" in error,
                f"Migration did not hit the lock budget: {error}")
        result, error = reader.communicate(timeout=12)
        require(reader.returncode == 0 and result.strip() == "7",
                f"Later reader did not recover after DDL left the queue: {error}")
        require(query(holds_read_lock()) == "t", "Initial reader was not still open after queue clears")
        require(query("""SELECT count(*) FROM pg_attribute
                         WHERE attrelid='migration_queue'::regclass
                           AND attname='delivery_zone' AND NOT attisdropped;""") == "0",
                "Timed-out migration left a column")
        send(holder, "ROLLBACK; \\quit")
        _, error = holder.communicate(timeout=8)
        require(holder.returncode == 0, f"Holder did not release cleanly: {error}")
        query("""BEGIN; SET LOCAL lock_timeout='2s';
                 ALTER TABLE migration_queue ADD COLUMN delivery_zone text; COMMIT;""")
        require(query("SELECT id, delivery_zone IS NULL FROM migration_queue;") == "7|t",
                "Explicit retry did not commit the additive change and preserve the original row")
        print("PASS: initial read held; DDL queued; later read waited behind DDL; lock timeout 55P03; "
              "later read resumed while holder remained; no partial schema; explicit retry committed.")
    finally:
        for client in clients:
            if client.poll() is None:
                client.kill()
                client.communicate(timeout=5)


def exercise():
    # pg_isready can succeed against the image's temporary initialization server;
    # require the final PID 1 postgres process before sending scenario SQL.
    deadline = time.monotonic() + 25
    while time.monotonic() < deadline:
        process = docker("exec", NAME, "cat", "/proc/1/comm")
        if process.stdout.strip() == "postgres" and docker(
            "exec", NAME, "pg_isready", "-U", OWNER, "-d", OWNER,
        ).returncode == 0:
            break
        time.sleep(0.25)
    else:
        raise RuntimeError("Isolated PostgreSQL did not start")
    require(query("SHOW server_version_num;") == "170006", "Expected PostgreSQL 17.6")
    lock_budget()
    query("""
        CREATE TABLE shipment (id integer PRIMARY KEY, region text NOT NULL);
        INSERT INTO shipment VALUES (1,'south'), (2,'north'), (3,'east'), (4,'west');
        BEGIN;
        SET LOCAL lock_timeout = '2s';
        ALTER TABLE shipment ADD COLUMN delivery_zone text;
        CREATE FUNCTION mirror_zone() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF TG_OP = 'INSERT' THEN
            NEW.region := coalesce(NEW.region, NEW.delivery_zone);
            NEW.delivery_zone := coalesce(NEW.delivery_zone, NEW.region);
          ELSIF NEW.region IS DISTINCT FROM OLD.region AND
                NEW.delivery_zone IS NOT DISTINCT FROM OLD.delivery_zone THEN
            NEW.delivery_zone := NEW.region;
          ELSIF NEW.delivery_zone IS DISTINCT FROM OLD.delivery_zone AND
                NEW.region IS NOT DISTINCT FROM OLD.region THEN
            NEW.region := NEW.delivery_zone;
          ELSIF NEW.region IS NOT DISTINCT FROM OLD.region AND
                NEW.delivery_zone IS NOT DISTINCT FROM OLD.delivery_zone THEN
            NEW.delivery_zone := coalesce(NEW.delivery_zone, NEW.region);
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER zone_bridge BEFORE INSERT OR UPDATE ON shipment
          FOR EACH ROW EXECUTE FUNCTION mirror_zone();
        ALTER TABLE shipment ADD CONSTRAINT zone_mirror
          CHECK (delivery_zone IS NOT NULL AND region = delivery_zone) NOT VALID;
        COMMIT;
    """)
    read_v2 = "SELECT coalesce(delivery_zone, region) FROM shipment WHERE id=4;"
    require(query(read_v2) == "west", "New reader cannot fall back for an old row")
    query("INSERT INTO shipment (id, region) VALUES (5,'central');")
    query("INSERT INTO shipment (id, delivery_zone) VALUES (6,'remote');")
    query("INSERT INTO shipment VALUES (7,'left','right');", error="23514")
    query("ALTER TABLE shipment VALIDATE CONSTRAINT zone_mirror;", error="23514")
    batch = """
        WITH pending AS (
          SELECT id FROM shipment WHERE delivery_zone IS NULL ORDER BY id LIMIT 2 FOR UPDATE
        )
        UPDATE shipment s SET delivery_zone = s.region FROM pending p
        WHERE s.id = p.id AND s.delivery_zone IS NULL RETURNING s.id;
    """
    require(sorted(query(batch).splitlines()) == ["1", "2"], "Initial batch did not stop at its bound")
    query("UPDATE shipment SET region='coast' WHERE id=3;")  # Old client writes between batches.
    require(query(batch) == "4" and query(batch) == "", "Resume skipped or rewrote a row")
    require(query("SELECT count(*) FROM shipment WHERE region IS DISTINCT FROM delivery_zone;") == "0",
            "Mixed-version writes left drift")
    query("ALTER TABLE shipment VALIDATE CONSTRAINT zone_mirror;")
    require(query("SELECT convalidated FROM pg_constraint WHERE conname='zone_mirror';") == "t",
            "Validation evidence missing")
    query("UPDATE shipment SET delivery_zone='island' WHERE id=6;")
    require(query("SELECT region FROM shipment WHERE id=6;") == "island",
            "Old reader cannot see the new app's write")
    query("UPDATE shipment SET region='legacy-rollback' WHERE id=6;")
    require(query("SELECT delivery_zone FROM shipment WHERE id=6;") == "legacy-rollback",
            "Returning to the old app before contraction lost a write")
    query("""
        BEGIN;
        SET LOCAL lock_timeout = '2s';
        ALTER TABLE shipment ALTER COLUMN delivery_zone SET NOT NULL;
        DROP TRIGGER zone_bridge ON shipment;
        ALTER TABLE shipment DROP CONSTRAINT zone_mirror, DROP COLUMN region;
        DROP FUNCTION mirror_zone();
        COMMIT;
    """)
    query("SELECT region FROM shipment;", error="42703")
    query("INSERT INTO shipment (id, delivery_zone) VALUES (7,'plateau');")
    require(query("SELECT string_agg(delivery_zone,',' ORDER BY id) FROM shipment;")
            == "south,north,coast,west,central,legacy-rollback,plateau", "Final records do not match")
    print("PASS: PostgreSQL 17.6; mixed-version reads/writes; batch 2+1+0; early validation rejected;"
          " compatibility verified before and broken for old SQL after contract.")


def main():
    start_env = {**os.environ, "POSTGRES_PASSWORD": secrets.token_urlsafe(24)}
    container = ""
    try:
        container = run(
            "run", "--pull=never", "--detach", "--rm", "--name", NAME, "--label", LABEL,
            "--network=none", "--env", f"POSTGRES_USER={OWNER}", "--env", f"POSTGRES_DB={OWNER}",
            "--env", "POSTGRES_PASSWORD", IMAGE, timeout=35, env=start_env,
        )
        require(valid_id(container), "Unexpected container ID")
        exercise()
    finally:
        prior_error = sys.exc_info()[1]
        try:
            cleanup(container)
        except (RuntimeError, OSError, subprocess.SubprocessError) as cleanup_error:
            if prior_error is None:
                raise
            print(f"Fixture cleanup also failed: {cleanup_error}", file=sys.stderr)


def cleanup(launched_id):
    # Include ambiguous launch failures: Docker may start before the CLI times out.
    # Confirm label, generated name, image and immutable ID before stopping anything.
    matches = owned_containers()
    if not matches:
        return
    require(len(matches) == 1 and valid_id(matches[0]), "Unexpected fixture identity")
    owned = matches[0]
    require(not valid_id(launched_id) or owned == launched_id, "Refusing cleanup of a different ID")
    fmt = '{{.Id}}|{{.Name}}|{{.Config.Image}}|{{index .Config.Labels "org.training.fixture"}}'
    require(run("inspect", "--format", fmt, owned, timeout=5) == f"{owned}|/{NAME}|{IMAGE}|{NAME}",
            "Refusing cleanup without matching fixture identity")
    run("stop", "--time", "3", owned)
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        if not owned_containers():
            return
        time.sleep(0.1)
    raise RuntimeError("Auto-removal of the fixture was not verified")

def valid_id(value):
    return len(value) == 64 and all(c in "0123456789abcdef" for c in value)


def owned_containers():
    return run("container", "ls", "--all", "--no-trunc", "--filter", f"label={LABEL}",
               "--format", "{{.ID}}", timeout=5).splitlines()

if __name__ == "__main__":
    main()
