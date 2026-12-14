"""Exercise pathname lookup with an unprivileged Linux child process."""
import errno
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


@unittest.skipUnless(sys.platform == "linux", "requires Linux directory permissions")
class DirectorySearch(unittest.TestCase):
    def test_ancestor_search_is_distinct_from_listing_and_file_read(self):
        if os.geteuid() == 0:
            self.skipTest("root can bypass discretionary permission checks")

        with TemporaryDirectory() as directory:
            ancestor = Path(directory) / "reports"
            ancestor.mkdir()
            report = ancestor / "service.log"
            report.write_text("ready", encoding="utf-8")

            def probe(action, path):
                code = (
                    "import pathlib,sys\n"
                    "p=pathlib.Path(sys.argv[2])\n"
                    "try:\n"
                    " print(p.read_text() if sys.argv[1]=='read' else sorted(x.name for x in p.iterdir()))\n"
                    "except OSError as e:\n"
                    " raise SystemExit(e.errno)\n"
                )
                return subprocess.run(
                    [sys.executable, "-c", code, action, str(path)],
                    check=False, capture_output=True, text=True, timeout=5,
                )

            try:
                report.chmod(0o600)
                ancestor.chmod(0o400)
                self.assertIn("service.log", probe("list", ancestor).stdout)
                self.assertEqual(probe("read", report).returncode, errno.EACCES)

                ancestor.chmod(0o100)
                self.assertEqual(probe("list", ancestor).returncode, errno.EACCES)
                result = probe("read", report)
                self.assertEqual((result.returncode, result.stdout.strip()), (0, "ready"))

                report.chmod(0o200)
                self.assertEqual(probe("read", report).returncode, errno.EACCES)
            finally:
                ancestor.chmod(0o700)
                report.chmod(0o600)
