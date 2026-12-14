"""Exercise both Linux config writers via their user-facing CLI."""
from pathlib import Path
import subprocess
import sys
import unittest


@unittest.skipUnless(sys.platform == "linux", "requires Linux path and descriptor behavior")
class AtomicConfigTest(unittest.TestCase):
    def run_lab(self, *args):
        script = Path(__file__).with_name("linux_atomic_config.py")
        return subprocess.run(
            [sys.executable, "-B", str(script), *args],
            capture_output=True, text=True, timeout=20,
        )

    def test_staged_replace_keeps_readers_on_complete_config(self):
        result = self.run_lab()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("during=8080; new open=8081; prior descriptor=8080", result.stdout)

    def test_in_place_negative_control_loses_complete_old_config(self):
        result = self.run_lab("--in-place")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("reader saw incomplete config:", result.stderr)


if __name__ == "__main__":
    unittest.main()
