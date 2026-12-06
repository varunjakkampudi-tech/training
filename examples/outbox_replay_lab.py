"""Transactional outbox replay in two disposable SQLite files."""
import json
import os
from contextlib import closing
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

PREFIX = "training-outbox-"
EVENT = "synthetic-event-1"
TICKET = "synthetic-ticket-1"
DELTA = 1
CRASH = 73
PRODUCER = "producer.sqlite"
CONSUMER = "consumer.sqlite"


def connect(path):
    return sqlite3.connect(path, isolation_level=None, timeout=3)


def produce(path, crash=False):
    with closing(connect(path)) as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("INSERT INTO tickets VALUES (?, ?)", (TICKET, "accepted"))
        db.execute("INSERT INTO outbox VALUES (?, ?, ?, 0)", (EVENT, TICKET, DELTA))
        if crash:
            os._exit(CRASH)
        db.execute("COMMIT")


def consume(path, event, ticket, delta, crash=None):
    with closing(connect(path)) as db:
        db.execute("BEGIN IMMEDIATE")
        saved = db.execute(
            "INSERT INTO inbox VALUES (?, ?, ?) ON CONFLICT(event_id) DO NOTHING",
            (event, ticket, delta),
        )
        if saved.rowcount:
            db.execute(
                """INSERT INTO projection VALUES (?, ?)
                ON CONFLICT(ticket) DO UPDATE SET total = projection.total + excluded.total""",
                (ticket, delta),
            )
        elif db.execute("SELECT ticket, delta FROM inbox WHERE event_id = ?", (event,)).fetchone() != (ticket, delta):
            raise ValueError("event ID was reused with different data")
        if crash == "before":
            os._exit(CRASH)
        db.execute("COMMIT")
        if crash == "after":
            os._exit(CRASH)
        return "applied" if saved.rowcount else "duplicate"


def owned_directory(path):
    local = Path(path).resolve(strict=True)
    parent = Path(tempfile.gettempdir()).resolve(strict=True)
    if local.parent != parent or not local.name.startswith(PREFIX) or not local.is_dir():
        raise ValueError("expected an owned local lab directory")
    return local


def worker(path, action):
    directory = owned_directory(path)
    for name in (PRODUCER, CONSUMER):
        file = directory / name
        if not file.is_file() or file.is_symlink() or file.resolve().parent != directory:
            raise ValueError("unexpected lab database")
    if action == "producer-crash":
        produce(directory / PRODUCER, crash=True)
        raise RuntimeError("expected child exit")
    if action not in ("consumer-before", "consumer-after", "consumer-retry"):
        raise ValueError("invalid lab action")
    with closing(connect(directory / PRODUCER)) as db:
        pending = db.execute("SELECT event_id, ticket, delta FROM outbox WHERE acknowledged = 0").fetchone()
    if pending is None:
        raise RuntimeError("expected a pending event")
    crash = {"consumer-before": "before", "consumer-after": "after"}.get(action)
    print(consume(directory / CONSUMER, *pending, crash=crash))


def run_lab():
    with tempfile.TemporaryDirectory(prefix=PREFIX) as scratch:
        directory = owned_directory(scratch)
        producer = directory / PRODUCER
        consumer = directory / CONSUMER
        with closing(connect(producer)) as db:
            db.executescript("""
                CREATE TABLE tickets(ticket TEXT PRIMARY KEY, state TEXT NOT NULL);
                CREATE TABLE outbox(event_id TEXT PRIMARY KEY, ticket TEXT NOT NULL,
                    delta INTEGER NOT NULL, acknowledged INTEGER NOT NULL);
            """)
        with closing(connect(consumer)) as db:
            db.executescript("""
                CREATE TABLE inbox(event_id TEXT PRIMARY KEY, ticket TEXT NOT NULL, delta INTEGER NOT NULL);
                CREATE TABLE projection(ticket TEXT PRIMARY KEY, total INTEGER NOT NULL);
            """)

        def snapshot():
            with closing(connect(producer)) as db:
                orders = db.execute("SELECT COUNT(*) FROM tickets").fetchone()[0]
                outbox = db.execute("SELECT COUNT(*) FROM outbox").fetchone()[0]
                ack = db.execute("SELECT COUNT(*) FROM outbox WHERE acknowledged = 1").fetchone()[0]
            with closing(connect(consumer)) as db:
                inbox = db.execute("SELECT COUNT(*) FROM inbox").fetchone()[0]
                total = db.execute("SELECT COALESCE(SUM(total), 0) FROM projection").fetchone()[0]
            return {"tickets": orders, "outbox": outbox, "acknowledged": ack,
                    "inbox": inbox, "projected_total": total}

        def deliver(action, expected):
            result = subprocess.run(
                [sys.executable, "-B", str(Path(__file__).resolve()), "--fixture-worker", str(directory), action],
                capture_output=True, text=True, timeout=6, check=False,
            )
            if result.returncode != expected:
                raise RuntimeError(f"fixture {action} exited {result.returncode}: {result.stderr}")
            return result.stdout.strip()

        deliver("producer-crash", CRASH)
        before = snapshot()
        produce(producer)
        committed = snapshot()
        deliver("consumer-before", CRASH)
        effect_rolled_back = snapshot()
        deliver("consumer-after", CRASH)
        effect_committed = snapshot()
        retry = deliver("consumer-retry", 0)
        with closing(connect(producer)) as db:
            changed = db.execute("UPDATE outbox SET acknowledged = 1 WHERE event_id = ? AND acknowledged = 0",
                                 (EVENT,))
            if changed.rowcount != 1:
                raise RuntimeError("expected one acknowledged outbox row")
        final = snapshot()
        try:
            consume(consumer, EVENT, TICKET, DELTA + 1)
        except ValueError as error:
            if str(error) != "event ID was reused with different data":
                raise
        else:
            raise RuntimeError("conflicting event was not rejected")
        after_conflicting_id = snapshot()
    if directory.exists():
        raise RuntimeError("temporary database directory remained")
    return {"producer_exit_before_commit": before, "producer_commit": committed,
            "consumer_exit_before_commit": effect_rolled_back, "consumer_exit_after_commit": effect_committed,
            "replay": retry, "after_ack": final, "conflicting_id_rejected": after_conflicting_id, "scratch_removed": True}


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "--fixture-worker":
        worker(sys.argv[2], sys.argv[3])
    elif len(sys.argv) == 1:
        print(json.dumps(run_lab(), indent=2))
    else:
        raise SystemExit("Run the documented outbox lab without arguments.")
