"""Test the synthetic booking lab in a private, temporary PostgreSQL cluster."""

import os
from pathlib import Path
import queue
import secrets
import shutil
import socket
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def exercise(directory, sql_file):
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("PG")}
    for tool in ("initdb", "pg_ctl", "psql", "pg_dump"):
        require(shutil.which(tool), "Add the installed PostgreSQL bin directory to PATH: missing " + tool)
    cluster = directory / "cluster"
    log = directory / "server.log"
    credential = directory / "init-password.txt"
    password = secrets.token_urlsafe(24)
    credential.write_text(password + "\n", encoding="ascii")

    def run(args, expected=0):
        result = subprocess.run(
            args, cwd=directory, env=env, text=True, encoding="utf-8", errors="replace",
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False, timeout=45,
        )
        require(result.returncode == expected,
                f"{args[0]} exited {result.returncode}:\n{result.stdout}\n{result.stderr}")
        return result.stdout.strip()

    run(["initdb", "-D", str(cluster), "--username=lab_owner",
         "--auth=scram-sha-256", "--pwfile=" + str(credential), "--encoding=UTF8", "--locale=C"])
    credential.unlink()
    with socket.socket(socket.AF_INET) as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    connect = ["-h", "127.0.0.1", "-p", str(port), "-U", "lab_owner"]
    env.update(PGPASSWORD=password, PGCONNECT_TIMEOUT="5")
    lifecycle = ["pg_ctl", "-D", str(cluster)]
    try:
        # On Windows the detached server can inherit pg_ctl's pipe handles.
        # Use file redirection so the subprocess call can finish on readiness.
        control_log = directory / "startup.log"
        with control_log.open("w", encoding="utf-8") as output:
            started = subprocess.run(
                lifecycle + ["-l", str(log), "-o", f"-p {port} -h 127.0.0.1", "-w", "-t", "20", "start"],
                cwd=directory, env=env, stdout=output, stderr=subprocess.STDOUT,
                check=False, timeout=25,
            )
        require(started.returncode == 0, control_log.read_text(encoding="utf-8", errors="replace"))
        psql = ["psql", "-X", "-w", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", *connect]
        def query(sql, database="postgres"):
            return run(psql + ["-d", database, "-c", sql])

        require(query("SELECT current_user") == "lab_owner", "Incorrect database identity")
        query("CREATE DATABASE training_bookings")
        query("CREATE DATABASE training_restore")
        database = "training_bookings"
        print(run(psql + ["-d", database, "-v", "training_ephemeral=1", "-f", str(sql_file)]))
        write = ("INSERT INTO booking_lab.reservation (room_id, starts_at, guest_ref) "
                 "VALUES (1, '2030-01-02 10:00+00', 'synthetic-concurrent')")
        with subprocess.Popen(psql + ["-d", database], cwd=directory, env=env,
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                              text=True, encoding="utf-8", errors="replace") as first:
            if not first.stdin or not first.stdout:
                raise RuntimeError("Could not establish the first transaction's pipes")
            result = queue.Queue()
            Thread(target=lambda: result.put(first.stdout.readline().strip()), daemon=True).start()
            try:
                first.stdin.write("BEGIN; " + write + "; SELECT 'lock-ready';\n")
                first.stdin.flush()
                require(result.get(timeout=10) == "lock-ready", "First transaction did not acquire its key")
                blocked = query(
                    "SET lock_timeout='500ms'; DO $$ BEGIN " + write
                    + "; RAISE EXCEPTION 'Write did not wait for concurrent unique key'; "
                    "EXCEPTION WHEN lock_not_available THEN RAISE NOTICE 'key wait observed'; END $$;",
                    database,
                )
                require(not blocked, "Expected controlled timeout, not query rows")
                first.stdin.write("COMMIT; \\q\n")
                first.stdin.flush()
                require(first.wait(timeout=10) == 0, "First transaction could not commit")
                duplicate = query(
                    "DO $$ BEGIN " + write
                    + "; RAISE EXCEPTION 'Duplicate was accepted after commit'; "
                    "EXCEPTION WHEN unique_violation THEN NULL; END $$;",
                    database,
                )
                require(not duplicate, "Unexpected duplicate check result")
            finally:
                if first.poll() is None:
                    first.terminate()
        dump = directory / "synthetic-logical-backup.sql"
        run(["pg_dump", "-w", *connect, "-d", database, "-f", str(dump)])
        run(psql + ["-d", "training_restore", "-f", str(dump)])
        counts = "SELECT string_agg(name || ':' || confirmed, ',' ORDER BY name) FROM booking_lab.room_booking_counts"
        expected = "Atlas:3,Beacon:1,Cedar:0"
        require(query(counts, database) == query(counts, "training_restore") == expected,
                "Restore verification did not match the source")
        query("INSERT INTO booking_lab.reservation (room_id,starts_at,guest_ref) "
              "VALUES (2,'2030-01-02 10:00+00','restore-only')", "training_restore")
        require(query(counts, "training_restore") == "Atlas:3,Beacon:2,Cedar:0"
                and query(counts, database) == expected, "Restore must be independently writable")
        print("PASS: constraints, windows, migration, competing transactions, and independent restore.")
    finally:
        status = subprocess.run(lifecycle + ["status"], cwd=directory, env=env,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
        if status.returncode == 0:
            run(lifecycle + ["-m", "fast", "-w", "-t", "20", "stop"])


if __name__ == "__main__":
    with TemporaryDirectory(prefix="training-postgresql-") as scratch:
        exercise(Path(scratch), Path(__file__).resolve().with_name("postgresql-booking.sql"))
