"""Prove that a trusted synthetic snapshot must be pruned before reuse."""
from contextlib import closing
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

from privacy_telemetry import RETENTION_MINUTES, ingest, open_store, prune_batch, read_recent


def stage_synthetic_snapshot(snapshot, quarantine, now_minute, *, max_batches=10):
    """The caller supplies a fresh private staging database; nothing is published."""
    if type(max_batches) is not int or not 1 <= max_batches <= 10:
        raise ValueError("expected 1..10 cleanup batches")
    if quarantine.execute("SELECT count(*) FROM sqlite_master").fetchone()[0]:
        raise ValueError("quarantine must be empty")
    if type(now_minute) is not int or not 0 <= now_minute < 2**53:
        raise ValueError("expected a trusted UTC minute")
    if snapshot.execute("SELECT count(*) FROM telemetry").fetchone()[0] > 1000:
        raise ValueError("snapshot exceeds the training fixture row limit")
    snapshot.backup(quarantine)
    cutoff = now_minute - RETENTION_MINUTES
    for _ in range(max_batches):
        prune_batch(quarantine, now_minute=now_minute, limit=100)
        if quarantine.execute(
            "SELECT count(*) FROM telemetry WHERE observed_minute <= ?", (cutoff,)
        ).fetchone()[0] == 0:
            break
    else:
        raise RuntimeError("expired telemetry remains; keep restore quarantined")
    # A future-dated sample is not covered by this synthetic restore policy.
    if quarantine.execute(
        "SELECT count(*) FROM telemetry WHERE observed_minute > ?", (now_minute,)
    ).fetchone()[0]:
        raise RuntimeError("future telemetry remains; keep restore quarantined")
    return read_recent(quarantine, now_minute=now_minute)


class RestoreEvidence(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory(prefix="training-privacy-restore-")
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)
        self.now = 20_000
        self.cutoff = self.now - RETENTION_MINUTES

    def add(self, db, stamp):
        ingest(db, {"operation": "ticket_list", "outcome": "ok",
                    "latency_ms": 25, "ticket_title": "SYNTHETIC"}, observed_minute=stamp)

    def stamps(self, db):
        return [row[0] for row in db.execute("SELECT observed_minute FROM telemetry ORDER BY observed_minute")]

    def test_primary_prune_does_not_prune_existing_backup(self):
        with closing(open_store(self.path / "primary.sqlite")) as primary, \
             closing(sqlite3.connect(self.path / "pre-prune.sqlite")) as snapshot:
            for stamp in (self.cutoff - 1, self.cutoff, self.cutoff + 1):
                self.add(primary, stamp)
            primary.backup(snapshot)
            self.assertEqual(prune_batch(primary, now_minute=self.now), 2)
            self.assertEqual(self.stamps(primary), [self.cutoff + 1])
            self.assertEqual(self.stamps(snapshot), [self.cutoff - 1,self.cutoff,self.cutoff + 1])
            with closing(sqlite3.connect(":memory:")) as quarantine:
                result = stage_synthetic_snapshot(snapshot, quarantine, self.now)
                self.assertEqual(self.stamps(quarantine), [self.cutoff + 1])
                self.assertEqual([row[0] for row in result], [self.cutoff + 1])
            self.assertEqual(self.stamps(snapshot), [self.cutoff - 1,self.cutoff,self.cutoff + 1])

    def test_staged_restore_fails_closed_if_cleanup_budget_exhausted(self):
        with closing(open_store(self.path / "snapshot.sqlite")) as snapshot, \
             closing(sqlite3.connect(":memory:")) as quarantine:
            for _ in range(101):
                self.add(snapshot, self.cutoff)
            with self.assertRaisesRegex(RuntimeError, "expired telemetry remains"):
                stage_synthetic_snapshot(snapshot, quarantine, self.now, max_batches=1)
            self.assertEqual(self.stamps(quarantine), [self.cutoff])
            self.assertEqual(len(self.stamps(snapshot)), 101)

    def test_oversized_snapshot_is_rejected_before_copy(self):
        with closing(open_store(self.path / "snapshot.sqlite")) as snapshot,              closing(sqlite3.connect(":memory:")) as quarantine:
            with snapshot:
                snapshot.executemany("INSERT INTO telemetry VALUES (?, ?, ?, ?)",
                                     [(self.now, "ticket_list", "ok", "under-100")] * 1001)
            with self.assertRaisesRegex(ValueError, "snapshot exceeds"):
                stage_synthetic_snapshot(snapshot, quarantine, self.now)
            self.assertEqual(quarantine.execute("SELECT count(*) FROM sqlite_master").fetchone()[0], 0)

    def test_future_timestamp_and_nonempty_stage_are_rejected(self):
        with closing(open_store(self.path / "snapshot.sqlite")) as snapshot, \
             closing(sqlite3.connect(":memory:")) as quarantine:
            self.add(snapshot, self.now + 1)
            with self.assertRaisesRegex(RuntimeError, "future telemetry"):
                stage_synthetic_snapshot(snapshot, quarantine, self.now)
            with self.assertRaisesRegex(ValueError, "quarantine must be empty"):
                stage_synthetic_snapshot(snapshot, quarantine, self.now)


if __name__ == "__main__":
    unittest.main(verbosity=2)
