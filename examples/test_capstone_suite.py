"""Run Node capstone suites as part of the standard test command."""
import shutil
import subprocess
import unittest
from pathlib import Path


class CapstoneSuite(unittest.TestCase):
    def test_node_capstone_suites(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("Node.js not available")
        files = sorted(str(p) for p in Path(__file__).parent.glob("*capstone*.test.mjs"))
        self.assertTrue(files, "no capstone test files found")
        result = subprocess.run([node, "--test", *files], capture_output=True, text=True, timeout=600)
        self.assertEqual(result.returncode, 0, result.stdout[-4000:] + result.stderr[-4000:])


if __name__ == "__main__":
    unittest.main()
