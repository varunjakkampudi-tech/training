"""Verify an expand/backfill/contract rollout on disposable PostgreSQL 17.6."""
import os
import secrets
import subprocess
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


def query(sql, error=None):
    result = docker(
        "exec", "-i", NAME, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
        "-U", OWNER, "-d", OWNER, input_text="\\set VERBOSITY verbose\n" + sql + "\n",
    )
    if error is not None:
        require(result.returncode != 0 and f"ERROR:  {error}:" in result.stderr, result.stderr)
        return ""
    require(result.returncode == 0, result.stderr)
    return result.stdout.strip()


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
    # Remove only the container we own, verified by immutable ID and per-run label.
    start_env = {**os.environ, "POSTGRES_PASSWORD": secrets.token_urlsafe(24)}
    container = run(
        "run", "--pull=never", "--detach", "--rm", "--name", NAME, "--label", LABEL,
        "--network=none", "--env", f"POSTGRES_USER={OWNER}", "--env", f"POSTGRES_DB={OWNER}",
        "--env", "POSTGRES_PASSWORD", IMAGE, timeout=35, env=start_env,
    )
    require(len(container) == 64 and all(c in "0123456789abcdef" for c in container),
            "Unexpected container ID")
    try:
        exercise()
    finally:
        if docker("container", "inspect", container).returncode == 0:
            label = run("inspect", "--format", '{{index .Config.Labels "org.training.fixture"}}', container)
            require(label == NAME, "Refusing to remove a container without this run's label")
            run("stop", "--time", "3", container)


if __name__ == "__main__":
    main()
