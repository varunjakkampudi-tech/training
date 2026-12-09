"""Verify a logical PostgreSQL dump taken while a synthetic writer is active."""
import json
import os
import re
import secrets
import subprocess
import sys
import time

IMAGE = "postgres@sha256:00bc86618629af00d2937fdc5a5d63db3ff8450acf52f0636ec813c7f4902929"
NAME = "training-db-backup-" + secrets.token_hex(8)
OWNER = "training_backup"
LOCAL_HOSTS = ({"npipe:////./pipe/dockerDesktopLinuxEngine", "npipe:////./pipe/docker_engine"}
               if os.name == "nt" else {"unix:///var/run/docker.sock"})
DEFAULT_HOST = ("npipe:////./pipe/dockerDesktopLinuxEngine" if os.name == "nt"
                else "unix:///var/run/docker.sock")
HOST = os.environ.get("TRAINING_BACKUP_LOCAL_DOCKER", DEFAULT_HOST)
ENV = {key: value for key, value in os.environ.items()
       if key.upper() not in {"DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_TLS", "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH"}}
DOCKER = ["docker", "--host", HOST]
LABEL = "org.training.db-backup"
ID = re.compile(r"^[0-9a-f]{64}$")
DDL = "CREATE TABLE debit (value integer NOT NULL); CREATE TABLE credit (value integer NOT NULL);"
PAIR = "SELECT (SELECT value FROM debit), (SELECT value FROM credit);"


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def call(*args, checked=True, sql=None, timeout=25, env=ENV):
    result = subprocess.run([*DOCKER, *args], input=sql, timeout=timeout, env=env,
                            text=True, encoding="utf-8", capture_output=True)
    if checked:
        require(result.returncode == 0, result.stderr.strip() or "Docker command failed")
    return result


def run(*args, **options):
    return call(*args, **options).stdout.strip()


def psql(database):
    return ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", OWNER, "-d", database]


def query(container, sql, database=OWNER, timeout=15):
    return run("exec", "-i", container, *psql(database), sql=sql + "\n", timeout=timeout)


def wait_for(probe, label, seconds):
    end = time.monotonic() + seconds
    while (left := end - time.monotonic()) > 0:
        if probe(left):
            return
        time.sleep(0.12)
    raise RuntimeError(label)


def author_ready(container, wait):
    deadline = time.monotonic() + wait
    process = call("exec", container, "cat", "/proc/1/comm", checked=False, timeout=wait)
    remaining = deadline - time.monotonic()
    return (process.returncode == 0 and process.stdout.strip() == "postgres" and remaining > 0
            and call("exec", container, "pg_isready", "-U", OWNER, "-d", OWNER,
                     checked=False, timeout=remaining).returncode == 0)


def same_transfer_state(raw):
    parts = raw.split("|")
    return len(parts) == 2 and sum(map(int, parts)) == 100


def inspect_writer(container, timeout=15):
    return query(container, """
        SELECT count(DISTINCT l.relation)
        FROM pg_stat_activity a JOIN pg_locks l ON l.pid=a.pid
        WHERE a.application_name='training_active_writer'
          AND a.state='idle in transaction'
          AND l.mode='RowExclusiveLock' AND l.granted
          AND l.relation IN ('debit'::regclass,'credit'::regclass);
        """, timeout=timeout)


def scenario(container):
    wait_for(lambda left: author_ready(container, left), "PostgreSQL PID 1 did not become ready", 25)
    require(query(container, "SHOW server_version_num;") == "170006", "expected PostgreSQL 17.6")
    query(container, DDL + "INSERT INTO debit VALUES (80); INSERT INTO credit VALUES (20);")
    debit_before = query(container, "SELECT value FROM debit;")
    writer = subprocess.Popen(
        [*DOCKER, "exec", "-i", "-e", "PGAPPNAME=training_active_writer", container, *psql(OWNER)],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=ENV,
        text=True, encoding="utf-8",
    )
    try:
        writer.stdin.write("BEGIN; UPDATE debit SET value=50; UPDATE credit SET value=50;\n")
        writer.stdin.flush()
        wait_for(lambda left: inspect_writer(container, left) == "2",
                 "writer did not hold both relation write locks", 12)
        require(query(container, PAIR) == "80|20", "observer saw an uncommitted transfer")
        run("exec", container, "pg_dump", "-U", OWNER, "-d", OWNER, "--format=custom",
            "--file=/tmp/training.backup", timeout=35)
        require(inspect_writer(container) == "2", "writer was not still open after pg_dump")
        writer.stdin.write("COMMIT;\n")
        writer.stdin.flush()
        _, error = writer.communicate(timeout=12)
        require(writer.returncode == 0, error or "writer did not commit")
    finally:
        if writer.poll() is None:
            writer.kill()
            writer.communicate(timeout=5)
    live = query(container, PAIR)
    require(live == "50|50" and same_transfer_state(live), "source did not commit the new pair")
    query(container, "CREATE DATABASE recovered;")
    run("exec", container, "pg_restore", "-U", OWNER, "-d", "recovered", "--no-owner",
        "--exit-on-error", "/tmp/training.backup", timeout=35)
    restored = query(container, PAIR, database="recovered")
    require(restored == "80|20" and same_transfer_state(restored), f"unexpected restore: {restored}")
    mixed = debit_before + "|" + query(container, "SELECT value FROM credit;")
    require(mixed == "80|50" and not same_transfer_state(mixed), f"mixed read must fail: {mixed}")
    print("PASS: dump completed while both writer locks were held; source committed 50|50;")
    print("      fresh logical restore 80|20; mixed-time control 80|50 violates total 100.")


def cleanup(container):
    record = call("inspect", "--type=container", container or NAME, checked=False)
    if record.returncode and "No such" in record.stderr:
        return
    require(record.returncode == 0, "unable to verify disposable container cleanup")
    item, = json.loads(record.stdout)
    identity = item["Id"]
    require(ID.fullmatch(identity) and (not container or identity == container)
            and item["Name"] == "/" + NAME
            and item["Config"]["Labels"].get(LABEL) == NAME
            and item["Config"]["Image"] == IMAGE, "refusing cleanup of unverified container")
    run("rm", "--force", "--volumes", identity)
    after = call("inspect", "--type=container", identity, checked=False)
    require(after.returncode != 0 and "No such" in after.stderr, "disposable container still present")


def main():
    require(HOST in LOCAL_HOSTS, "choose an explicitly supported local Docker engine")
    run("image", "inspect", IMAGE)
    container = ""
    try:
        result = run("run", "--pull=never", "--detach", "--name", NAME, "--label", f"{LABEL}={NAME}",
                     "--network=none", "--env", f"POSTGRES_USER={OWNER}",
                     "--env", f"POSTGRES_DB={OWNER}", "--env", "POSTGRES_PASSWORD", IMAGE,
                     timeout=35, env={**ENV, "POSTGRES_PASSWORD":secrets.token_urlsafe(24)})
        require(ID.fullmatch(result), "unexpected Docker run result")
        container = result
        scenario(container)
    finally:
        original_error = sys.exc_info()[1]
        try:
            cleanup(container)
        except Exception as error:
            if original_error is None:
                raise
            print(f"Disposable fixture cleanup also failed: {error}", file=sys.stderr)


if __name__ == "__main__":
    main()
