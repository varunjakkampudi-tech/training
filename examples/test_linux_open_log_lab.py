from pathlib import Path
import subprocess
import sys
import unittest

from linux_open_log_lab import OLD_DATA, NEW_DATA, run_lab


@unittest.skipUnless(
    sys.platform == "linux" and Path("/proc/self/fd").is_dir(),
    "the lab observes real Linux procfs",
)
class OpenLogLabTest(unittest.TestCase):
    def test_run_lab_proves_inode_lifetime(self):
        evidence = run_lab()
        self.assertEqual(evidence["old_links_after_unlink"], 0)
        self.assertEqual(evidence["old_bytes_after_unlink"], len(OLD_DATA))
        self.assertEqual(evidence["new_bytes"], len(NEW_DATA))
        self.assertTrue(evidence["old_fd_closed"])

    def test_learner_cli(self):
        result = subprocess.run(
            [sys.executable, "-B", str(Path(__file__).with_name("linux_open_log_lab.py"))],
            capture_output=True, text=True, timeout=5, check=True,
        )
        self.assertIn("old_links_after_unlink=0", result.stdout.splitlines())
        self.assertIn("old_fd_closed=True", result.stdout.splitlines())
