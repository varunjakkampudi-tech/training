"""Verify exclusions or transaction isolation in a private PostgreSQL 17 cluster."""

import argparse
from contextlib import contextmanager
import os
from pathlib import Path
from queue import Queue
import secrets
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep

SCHEMA = """
CREATE EXTENSION btree_gist;
CREATE TABLE booking (
    id integer PRIMARY KEY,
    room_id integer NOT NULL,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    status text NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
    CHECK (isfinite(starts_at) AND isfinite(ends_at) AND starts_at < ends_at),
    CONSTRAINT no_room_overlap EXCLUDE USING gist (
        room_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&
    ) WHERE (status = 'confirmed')
);
"""


@contextmanager
def isolated_cluster(root):
    setting = os.environ.get("TRAINING_PG_BIN")
    server = Path(setting) if setting else None
    if server is None or not server.is_absolute():
        raise SystemExit("Set TRAINING_PG_BIN to an absolute PostgreSQL 17 bin directory.")
    client = Path(os.environ.get("TRAINING_PG_CLIENT_BIN", str(server)))
    if not client.is_absolute():
        raise SystemExit("TRAINING_PG_CLIENT_BIN must be absolute if supplied.")
    env = {key: value for key, value in os.environ.items() if not key.upper().startswith("PG")}
    env.update(LC_ALL="C", PGCONNECT_TIMEOUT="4")
    data = root / "data"
    password = secrets.token_hex(24)
    password_file = root / "password"
    descriptor = os.open(password_file, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(descriptor, "w") as output:
        output.write(password + "\n")

    def run(command, *, query=None, env_values=None):
        return subprocess.run(
            [str(part) for part in command], cwd=root, env=env_values or env,
            input=query, text=True, capture_output=True, timeout=15, check=True,
        ).stdout.strip()

    for tool in (server / "initdb", server / "pg_ctl", client / "psql"):
        if "PostgreSQL) 17." not in run([tool, "--version"]):
            raise RuntimeError(f"Expected PostgreSQL 17 for {tool}.")
    run([
        server / "initdb", "-D", data, "--username=training_owner",
        "--auth-local=reject", "--auth-host=scram-sha-256",
        "--pwfile", password_file, "--no-locale", "--encoding=UTF8",
    ])
    password_file.unlink()
    with socket.socket() as reservation:
        reservation.bind(("127.0.0.1", 0))
        port = reservation.getsockname()[1]
    control = [server / "pg_ctl", "-D", data]
    command = [
        client / "psql", "-XwqAt", "-h", "127.0.0.1", "-p", str(port),
        "-U", "training_owner", "-d", "postgres",
        "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose",
    ]
    env.update(PGPASSWORD=password, PGOPTIONS="-c statement_timeout=10000")

    def query(sql, app="training_observer"):
        return run(command, query=sql, env_values={**env, "PGAPPNAME": app})

    try:
        run(control + [
            "-w", "-t", "8", "-l", root / "server.log", "-o",
            f"-h 127.0.0.1 -p {port} -c unix_socket_directories=''", "start",
        ])
        assert query("SHOW data_directory;") == str(data)
        assert query("SHOW listen_addresses;") == "127.0.0.1"
        yield command, env, query
    finally:
        if subprocess.run(
            [str(part) for part in control + ["status"]],
            cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=5, check=False,
        ).returncode == 0:
            try:
                run(control + ["-m", "fast", "-w", "-t", "8", "stop"])
            except subprocess.CalledProcessError:
                run(control + ["-m", "immediate", "-w", "-t", "8", "stop"])
                raise


def insert(row, room, start, end, status="confirmed"):
    # Only fixture constants are interpolated; use bound parameters for user input.
    return (
        "INSERT INTO booking VALUES "
        f"({row}, {room}, '2030-01-02 {start}+00', '2030-01-02 {end}+00', '{status}');"
    )


def require_error(query, statement, sqlstate, constraint=None):
    try:
        query(statement)
    except subprocess.CalledProcessError as error:
        assert sqlstate + ":" in error.stderr, error.stderr
        if constraint:
            assert constraint in error.stderr, error.stderr
    else:
        raise AssertionError(f"Expected SQLSTATE {sqlstate}, but PostgreSQL accepted the write.")


@contextmanager
def client(command, env, app):
    process = subprocess.Popen(
        command, env={**env, "PGAPPNAME": app}, text=True,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    try:
        yield process
    finally:
        if process.poll() is None:
            process.kill()
        process.communicate(timeout=5)


def write(process, script):
    process.stdin.write(script + "\n")
    process.stdin.flush()


def wait_for_blocker(query, first_pid, second_pid):
    until = monotonic() + 5
    while monotonic() < until:
        if query(f"SELECT {first_pid} = ANY(pg_blocking_pids({second_pid}));") == "t":
            return
        sleep(0.025)
    raise AssertionError("Session B did not wait on the observed PostgreSQL session A.")


def read_notice(process, script):
    notice = Queue()
    write(process, script)
    Thread(target=lambda: notice.put(process.stdout.readline().strip()), daemon=True).start()
    return notice.get(timeout=5)


def compete(command, env, query, room, *, commit):
    with client(command, env, "training_first") as first, client(command, env, "training_second") as second:
        # Confirm the first INSERT finished without using a sleep as proof.
        first_pid = int(read_notice(
            first, "BEGIN; " + insert(100 + room, room, "13:00", "14:00") + " SELECT pg_backend_pid();"
        ))
        # The preflight cannot see the other transaction's uncommitted row.
        second_pid, visible = read_notice(
            second, f"SELECT pg_backend_pid() || ':' || count(*) FROM booking WHERE room_id = {room};"
        ).split(":")
        assert visible == "0"
        second_pid = int(second_pid)
        write(second, "BEGIN; " + insert(200 + room, room, "13:30", "14:30") + " COMMIT;")
        wait_for_blocker(query, first_pid, second_pid)
        write(first, "COMMIT;" if commit else "ROLLBACK;")
        first.communicate(timeout=5)
        _, stderr = second.communicate(timeout=5)
        assert first.returncode == 0
        if commit:
            assert second.returncode != 0 and "23P01:" in stderr and "no_room_overlap" in stderr, stderr
        else:
            assert second.returncode == 0, stderr
        survivor = 100 + room if commit else 200 + room
        assert query(f"SELECT id FROM booking WHERE room_id = {room};") == str(survivor)


def verify(command, env, query):
    query(SCHEMA)
    query(insert(1, 1, "09:00", "10:00") + insert(2, 1, "10:00", "11:00"))
    query(insert(3, 2, "09:30", "10:30") + insert(4, 1, "09:30", "10:30", "cancelled"))
    require_error(query, insert(5, 1, "09:30", "10:30"), "23P01", "no_room_overlap")
    require_error(query, "UPDATE booking SET status = 'confirmed' WHERE id = 4;", "23P01")
    require_error(query, insert(6, 3, "11:00", "11:00"), "23514")
    assert query("SELECT count(*) FROM booking;") == "4"
    compete(command, env, query, 10, commit=True)
    compete(command, env, query, 11, commit=False)


def concurrent_departures(command, env, query, isolation):
    query("""
        DROP TABLE IF EXISTS lab_desk_coverage;
        CREATE TABLE lab_desk_coverage (agent integer PRIMARY KEY, active boolean NOT NULL);
        INSERT INTO lab_desk_coverage VALUES (1, true), (2, true);
    """)
    count_active = "SELECT count(*) FROM lab_desk_coverage WHERE active;"
    with client(command, env, "desk_first") as first, client(command, env, "desk_second") as second:
        first_read = read_notice(first, f"BEGIN ISOLATION LEVEL {isolation}; {count_active}")
        second_read = read_notice(second, f"BEGIN ISOLATION LEVEL {isolation}; {count_active}")
        assert (first_read, second_read) == ("2", "2"), (first_read, second_read)
        # Same snapshot-based decision; different rows. No sleep or polling.
        write(first, "UPDATE lab_desk_coverage SET active = false WHERE agent = 1; COMMIT;")
        _, first_error = first.communicate(timeout=5)
        assert first.returncode == 0, first_error
        write(second, "UPDATE lab_desk_coverage SET active = false WHERE agent = 2; COMMIT;")
        _, second_error = second.communicate(timeout=5)
        return second.returncode, second_error


def verify_write_skew(command, env, query):
    code, error = concurrent_departures(command, env, query, "REPEATABLE READ")
    assert code == 0, error
    assert query("SELECT count(*) FROM lab_desk_coverage WHERE active;") == "0"
    print("REPEATABLE READ: both saw 2 active agents; both committed; 0 remain.")

    code, error = concurrent_departures(command, env, query, "SERIALIZABLE")
    assert code != 0 and "40001:" in error, error
    assert query("SELECT agent FROM lab_desk_coverage WHERE active;") == "2"
    print("SERIALIZABLE: both saw 2; A committed; B got SQLSTATE 40001; 1 remains.")

    # New transaction, new decision. Retrying only B's old UPDATE would skip this check.
    replay = query("""
        BEGIN ISOLATION LEVEL SERIALIZABLE;
        SELECT count(*) FROM lab_desk_coverage WHERE active;
        UPDATE lab_desk_coverage SET active = false
        WHERE agent = 2 AND active
          AND (SELECT count(*) FROM lab_desk_coverage WHERE active) > 1
        RETURNING agent;
        COMMIT;
    """)
    assert replay == "1", replay  # count output only; UPDATE returned no row
    assert query("SELECT agent FROM lab_desk_coverage WHERE active;") == "2"
    print("RETRY: B saw 1 in the fresh transaction and made no change.")


def main():
    if not __debug__:
        raise SystemExit("Run this verifier with Python assertions enabled.")
    if sys.platform != "linux" or os.geteuid() == 0:
        raise SystemExit("Run as an unprivileged Linux user with local PostgreSQL 17 tools.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-skew", action="store_true", help="compare two isolation levels")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="training-pg-booking-") as directory:
        with isolated_cluster(Path(directory).resolve()) as (command, env, query):
            if args.write_skew:
                verify_write_skew(command, env, query)
            else:
                verify(command, env, query)
                print("PASS: interval boundaries, cancellation, invisible preflight, and observed commit/rollback waits.")


if __name__ == "__main__":
    main()
