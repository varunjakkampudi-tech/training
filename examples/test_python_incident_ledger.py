"""Verify the durable incident ledger via its real CLI and database."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("python_incident_ledger.py")


class IncidentLedgerTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.db = self.root / "lab.sqlite"

    def batch(self, name, *events):
        path = self.root / name
        path.write_text(
            "".join(json.dumps({"id": event_id, "severity": severity}) + "\n"
                    for event_id, severity in events),
            encoding="utf-8",
        )
        return path

    def run_batch(self, source):
        return subprocess.run(
            [sys.executable, "-B", str(SCRIPT), str(self.db), str(source)],
            capture_output=True, text=True, timeout=10,
        )

    def assert_counts(self, result, **expected):
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stderr, "")
        self.assertEqual(json.loads(result.stdout), {
            "info": 0, "warning": 0, "critical": 0, **expected
        })

    def test_restart_and_overlapping_workers_count_each_event_once(self):
        batch = self.batch("overlap.jsonl", ("a", "warning"), ("b", "info"), ("a", "warning"))
        with ThreadPoolExecutor(max_workers=2) as workers:
            results = list(workers.map(self.run_batch, (batch, batch)))
        for result in results:
            self.assert_counts(result, warning=1, info=1)
        self.assert_counts(self.run_batch(batch), warning=1, info=1)

    def test_conflict_after_an_insert_rolls_back_the_whole_batch(self):
        base = self.batch("base.jsonl", ("a", "warning"))
        self.assert_counts(self.run_batch(base), warning=1)
        invalid = self.batch("conflict.jsonl", ("b", "info"), ("a", "critical"))
        failed = self.run_batch(invalid)
        self.assertEqual(failed.returncode, 2)
        self.assertEqual(failed.stdout, "")
        self.assertIn("conflicting severities", failed.stderr)
        self.assert_counts(self.run_batch(base), warning=1)
        # A corrected retry proves b was not left behind by the failed batch.
        corrected = self.batch("corrected.jsonl", ("b", "critical"))
        self.assert_counts(self.run_batch(corrected), warning=1, critical=1)

    def test_busy_result_means_no_success_output_and_retry_is_safe(self):
        batch = self.batch("locked.jsonl", ("a", "warning"))
        db = sqlite3.connect(self.db, autocommit=True)
        self.addCleanup(db.close)
        db.execute("BEGIN IMMEDIATE")
        try:
            result = self.run_batch(batch)
            self.assertEqual(result.returncode, 3, result.stderr)
            self.assertEqual(result.stdout, "")
            self.assertIn("retry the same batch", result.stderr)
        finally:
            db.execute("ROLLBACK")
        self.assert_counts(self.run_batch(batch), warning=1)
        self.assert_counts(self.run_batch(batch), warning=1)


if __name__ == "__main__":
    unittest.main()
