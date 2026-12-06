import contextlib
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from privacy_telemetry import RETENTION_MINUTES, ingest, open_store, prune_batch, read_recent, summary


BASE = {"operation": "ticket_open", "outcome": "ok", "latency_ms": 275}


class PrivacyTelemetryTest(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory(prefix="training-telemetry-test-")
        self.addCleanup(temporary.cleanup)
        self.path = Path(temporary.name) / "synthetic.sqlite"
        self.db = open_store(self.path)
        self.addCleanup(self.db.close)

    def test_exact_schema_and_persisted_projection(self):
        ingest(self.db, {**BASE, "ticket_text": "SYNTHETIC_NOTE", "email": "synthetic@example.invalid",
                         "credentials": {"header": "SYNTHETIC_IGNORED"}, "user_id": "SYNTHETIC_ID"},
               observed_minute=20000)
        with contextlib.closing(open_store(self.path)) as reopened:
            columns = [row[1] for row in reopened.execute("PRAGMA table_info(telemetry)")]
            self.assertEqual(columns, ["observed_minute", "operation", "outcome", "latency_band"])
            self.assertEqual(reopened.execute("SELECT * FROM telemetry").fetchall(),
                             [(20000, "ticket_open", "ok", "100-to-499")])

    def test_finite_values_and_wrong_types_are_rejected_without_writes(self):
        changes = [{"operation": "SYNTHETIC_UNKNOWN"}, {"outcome": "SYNTHETIC_UNKNOWN"},
                   {"latency_ms": True}, {"latency_ms": -1}, {"latency_ms": 60001},
                   {"operation": ["ticket_open"]}, {"outcome": None}]
        for change in changes:
            with self.subTest(change=change), self.assertRaises(ValueError):
                ingest(self.db, {**BASE, **change}, observed_minute=20000)
        with self.assertRaises(ValueError):
            ingest(self.db, {"operation": "ticket_open"}, observed_minute=20000)
        self.assertEqual(self.db.execute("SELECT count(*) FROM telemetry").fetchone()[0], 0)

    def test_latency_bucket_boundaries(self):
        expected = {0: "under-100", 99: "under-100", 100: "100-to-499",
                    499: "100-to-499", 500: "500-plus", 60000: "500-plus"}
        for duration, bucket in expected.items():
            with self.subTest(duration=duration):
                self.assertEqual(summary("ticket_list", "unavailable", duration,
                                         observed_minute=20000)[-1], bucket)

    def test_read_and_bounded_purge_exact_retention_boundary(self):
        now = 20000
        cutoff = now - RETENTION_MINUTES
        for minute in (cutoff - 1, cutoff, cutoff, cutoff + 1, now + 1):
            ingest(self.db, BASE, observed_minute=minute)
        self.assertEqual([row[0] for row in read_recent(self.db, now_minute=now)], [cutoff + 1])
        self.assertEqual(prune_batch(self.db, now_minute=now, limit=2), 2)
        self.assertEqual(prune_batch(self.db, now_minute=now, limit=2), 1)
        self.assertEqual(prune_batch(self.db, now_minute=now, limit=2), 0)
        with contextlib.closing(open_store(self.path)) as reopened:
            self.assertEqual(reopened.execute(
                "SELECT observed_minute FROM telemetry ORDER BY observed_minute"
            ).fetchall(), [(cutoff + 1,), (now + 1,)])

    def test_invalid_batch_and_untrusted_clock_types_fail(self):
        for bad in (0, 1001, -1, True):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                prune_batch(self.db, now_minute=20000, limit=bad)
        for bad in (-1, True, "20000"):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                ingest(self.db, BASE, observed_minute=bad)
        self.assertEqual(self.db.execute("SELECT count(*) FROM telemetry").fetchone()[0], 0)
