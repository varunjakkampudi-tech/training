"""Verify stale deployment rejection with independent, disposable local jobs."""

from contextlib import closing
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep


def state(db):
    with closing(sqlite3.connect(db)) as connection, connection:
        return connection.execute(
            "SELECT generation, release FROM target WHERE id = 1"
        ).fetchone()


def promote(db, expected, release):
    with closing(sqlite3.connect(db)) as connection, connection:
        result = connection.execute(
            "UPDATE target SET generation = generation + 1, release = ? "
            "WHERE id = 1 AND generation = ?",
            (release, expected),
        )
        return result.rowcount == 1


def require(condition, detail):
    if not condition:
        raise AssertionError(detail)


def worker(database, expected, release, rendezvous=None):
    if rendezvous:
        require(state(database)[0] == expected, "older job did not see the approved generation")
        Path(rendezvous).touch(exist_ok=False)
        require(sys.stdin.readline().strip() == "continue", "older job was not resumed")
    return "PROMOTED" if promote(database, expected, release) else "STALE"


def exercise(directory):
    db = directory / "target.sqlite"
    ready = directory / "old-job-waiting"
    with closing(sqlite3.connect(db)) as connection, connection:
        connection.execute(
            "CREATE TABLE target (id INTEGER PRIMARY KEY CHECK (id = 1), "
            "generation INTEGER NOT NULL, release TEXT NOT NULL)"
        )
        connection.execute("INSERT INTO target VALUES (1, 0, 'known-good')")
    script = [sys.executable, os.fspath(Path(__file__).resolve()), "--job", os.fspath(db), "0"]
    older = subprocess.Popen(
        [*script, "older-approved", os.fspath(ready)],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    try:
        deadline = monotonic() + 5
        while not ready.exists() and older.poll() is None and monotonic() < deadline:
            sleep(0.01)
        require(ready.exists(), "older job did not reach the handoff")
        newer = subprocess.run(
            [*script, "newer-approved"], capture_output=True, text=True, timeout=5, check=True
        )
        require(newer.stdout.strip() == "PROMOTED" and state(db) == (1, "newer-approved"),
                "newer job did not commit generation 1")
        stdout, stderr = older.communicate("continue\n", timeout=5)
        require(older.returncode == 0, stderr)
        require(stdout.strip() == "STALE" and state(db) == (1, "newer-approved"),
                "stale job overwrote the newer release")
        retry = subprocess.run(
            [*script, "newer-approved"], capture_output=True, text=True, timeout=5, check=True
        )
        require(retry.stdout.strip() == "STALE" and state(db) == (1, "newer-approved"),
                "retry changed the active generation")
    finally:
        if older.poll() is None:
            older.kill()
            older.communicate(timeout=5)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--job":
        print(worker(sys.argv[2], int(sys.argv[3]), *sys.argv[4:]))
    else:
        with TemporaryDirectory(prefix="training-release-generation-") as temporary:
            exercise(Path(temporary))
        print("PASS: newer generation held; stale resume and retry made no target change.")
