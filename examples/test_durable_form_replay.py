"""Regression checks for the durable form replay lab."""
import runpy
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

LAB = runpy.run_path(str(Path(__file__).with_name("durable-form-replay.py")))


class FormReplayTests(unittest.TestCase):
    def test_main_proves_lost_response_recovery_and_concurrent_duplicates(self):
        LAB["main"]()

    def test_duplicate_and_unknown_fields_do_not_create_a_report(self):
        with TemporaryDirectory(prefix="training-form-input-") as folder:
            db = Path(folder) / "reports.sqlite3"
            with LAB["serve"](db) as port:
                request = LAB["request"]
                duplicate = [("intent", "safe-retry"), ("lesson", "forms"), ("lesson", "forms")]
                unknown = {"intent": "safe-retry", "lesson": "forms", "unused": "example"}
                self.assertEqual(request(port, "POST", "/feedback", duplicate)[0], 400)
                self.assertEqual(request(port, "POST", "/feedback", unknown)[0], 400)
                self.assertEqual(request(port, "GET", "/thanks/1")[0], 404)
                self.assertEqual(LAB["report_count"](db), 0)
                self.assertEqual(LAB["post"](port, "safe-retry")[0], 303)
                self.assertEqual(LAB["report_count"](db), 1)
