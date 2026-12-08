"""Two SQLite relay workers: lease takeover is not downstream deduplication."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier

from outbox_replay_lab import connect, consume, DELTA, EVENT, TICKET


@dataclass(frozen=True)
class Lease:
    event_id: str
    ticket: str
    delta: int
    worker: str
    epoch: int


def initialize(relay, consumer):
    with closing(connect(relay)) as db:
        db.executescript("""
            CREATE TABLE tickets(ticket TEXT PRIMARY KEY);
            CREATE TABLE outbox(
                event_id TEXT PRIMARY KEY, ticket TEXT NOT NULL, delta INTEGER NOT NULL,
                worker TEXT, epoch INTEGER NOT NULL DEFAULT 0, until INTEGER,
                acknowledged INTEGER NOT NULL DEFAULT 0
            );
        """)
        db.execute("BEGIN IMMEDIATE")
        db.execute("INSERT INTO tickets VALUES (?)", (TICKET,))
        db.execute("INSERT INTO outbox(event_id, ticket, delta) VALUES (?, ?, ?)",
                   (EVENT, TICKET, DELTA))
        db.execute("COMMIT")
    with closing(connect(consumer)) as db:
        db.executescript("""
            CREATE TABLE inbox(event_id TEXT PRIMARY KEY, ticket TEXT NOT NULL, delta INTEGER NOT NULL);
            CREATE TABLE projection(ticket TEXT PRIMARY KEY, total INTEGER NOT NULL);
        """)


def claim(path, worker, now, duration=5):
    # The lab provides a shared logical clock. Never hold this transaction during delivery.
    with closing(connect(path)) as db:
        db.execute("BEGIN IMMEDIATE")
        record = db.execute(
            """SELECT event_id, ticket, delta, epoch FROM outbox
               WHERE acknowledged=0 AND (until IS NULL OR until <= ?)
               ORDER BY event_id LIMIT 1""", (now,),
        ).fetchone()
        if record is None:
            db.execute("COMMIT")
            return None
        event, ticket, delta, epoch = record
        db.execute("UPDATE outbox SET worker=?, epoch=?, until=? WHERE event_id=?",
                   (worker, epoch + 1, now + duration, event))
        db.execute("COMMIT")
        return Lease(event, ticket, delta, worker, epoch + 1)


def acknowledge(path, lease, now):
    with closing(connect(path)) as db:
        return db.execute(
            """UPDATE outbox SET acknowledged=1
               WHERE event_id=? AND acknowledged=0
               AND worker=? AND epoch=? AND until > ?""",
            (lease.event_id, lease.worker, lease.epoch, now),
        ).rowcount == 1


def deliver(path, lease):
    return consume(path, lease.event_id, lease.ticket, lease.delta)


def collide_at_same_time(path, now):
    barrier = Barrier(2, timeout=3)

    def contender(worker):
        barrier.wait()
        return claim(path, worker, now)

    with ThreadPoolExecutor(max_workers=2) as pool:
        return list(pool.map(contender, ("worker-a", "worker-b")))


def run():
    with TemporaryDirectory(prefix="training-outbox-leases-") as scratch:
        root = Path(scratch)
        relay, consumer = root / "relay.sqlite", root / "consumer.sqlite"
        initialize(relay, consumer)
        first, = [lease for lease in collide_at_same_time(relay, 10) if lease]
        other = "worker-b" if first.worker == "worker-a" else "worker-a"
        if claim(relay, other, 14) is not None or acknowledge(relay, first, 15):
            raise RuntimeError("An unexpired contender or expired acknowledgement was accepted")
        replacement = claim(relay, other, 15)
        if replacement is None or replacement.epoch != first.epoch + 1:
            raise RuntimeError("Lease takeover did not advance the fencing epoch")
        if acknowledge(relay, first, 16):
            raise RuntimeError("Stale acknowledgement was accepted after takeover")
        restarted = claim(relay, other, 20)
        if restarted is None or restarted.epoch != replacement.epoch + 1:
            raise RuntimeError("Reused worker identity did not get a fresh epoch")
        if acknowledge(relay, replacement, 21):
            raise RuntimeError("A stale epoch was accepted for the same worker identity")
        if deliver(consumer, restarted) != "applied" or deliver(consumer, first) != "duplicate":
            raise RuntimeError("Expected one applied effect and one late duplicate")
        if not acknowledge(relay, restarted, 21) or claim(relay, first.worker, 25) is not None:
            raise RuntimeError("Current owner could not finish or event remained claimable")
        with closing(connect(consumer)) as db:
            if db.execute("SELECT total FROM projection WHERE ticket=?", (TICKET,)).fetchone() != (1,):
                raise RuntimeError("Projection mutated more than once")
        print("PASS: one claimant, exact expiry takeover, stale acknowledgement rejected, late duplicate, one effect")


if __name__ == "__main__":
    run()
