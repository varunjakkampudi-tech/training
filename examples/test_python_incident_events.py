from io import StringIO
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from python_incident_events import InvalidInput, MAX_LINE_CHARS, summarize


class IncidentTest(unittest.TestCase):
    def test_empty_and_blank_lines(self):
        self.assertEqual(summarize(StringIO("\n")), {"info": 0, "warning": 0, "critical": 0})

    def test_stream_counts_replay_once(self):
        source = StringIO(
            '{"id":"a","severity":"warning"}\n'
            '{"id":"b","severity":"critical","other":"allowed"}\n'
            '{"id":"a","severity":"warning"}\n'
        )
        self.assertEqual(summarize(source), {"info": 0, "warning": 1, "critical": 1})

    def test_conflict_is_not_silently_ignored(self):
        source = StringIO('{"id":"a","severity":"warning"}\n{"id":"a","severity":"info"}\n')
        with self.assertRaisesRegex(InvalidInput, "conflicting"):
            summarize(source)

    def test_boundary_rejects_malformed_json_and_shapes(self):
        for raw in ("{", "[]", '{"id":true,"severity":"info"}', '{"id":"abc","severity":"urgent"}'):
            with self.subTest(raw=raw), self.assertRaisesRegex(InvalidInput, "line 2"):
                summarize(StringIO("\n" + raw))

    def test_size_limits(self):
        with self.assertRaisesRegex(InvalidInput, "input size limit"):
            summarize(StringIO(" " * (MAX_LINE_CHARS + 1)))
        with patch("python_incident_events.MAX_IDS", 1):
            with self.assertRaisesRegex(InvalidInput, "too many distinct"):
                summarize(StringIO('{"id":"a","severity":"info"}\n{"id":"b","severity":"info"}\n'))

    def test_cli_output_and_error_boundary(self):
        script = Path(__file__).with_name("python_incident_events.py")
        with TemporaryDirectory() as directory:
            fixture = Path(directory) / "incidents.jsonl"
            fixture.write_text('{"id":"a","severity":"info"}\n', encoding="utf-8")
            cmd = [sys.executable, str(script), str(fixture)]
            good = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=10)
            self.assertEqual((good.returncode, good.stderr), (0, ""))
            self.assertEqual(json.loads(good.stdout), {"info": 1, "warning": 0, "critical": 0})
            sensitive_placeholder = "never-echo-synthetic-payload"
            fixture.write_text(sensitive_placeholder + "\n", encoding="utf-8")
            bad = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=10)
            self.assertEqual((bad.returncode, bad.stdout), (2, ""))
            self.assertIn("line 1", bad.stderr)
            self.assertNotIn(sensitive_placeholder, bad.stderr)


if __name__ == "__main__":
    unittest.main()
