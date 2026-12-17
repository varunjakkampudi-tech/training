"""Demonstrate hard links and interpret synthetic filesystem readings."""
from pathlib import Path
import tempfile
import unittest


def diagnose(blocks_available, inodes_available):
    if blocks_available == 0 and inodes_available == 0:
        return "both exhausted"
    if inodes_available == 0:
        return "inode exhaustion"
    if blocks_available == 0:
        return "block exhaustion"
    return "capacity available; check quota and mount"


def link_demo():
    with tempfile.TemporaryDirectory() as folder:
        original = Path(folder) / "original"
        alias = original.with_name("alias")
        original.write_text("demo")
        alias.hardlink_to(original)
        before = original.stat()
        assert before.st_ino == alias.stat().st_ino
        original.unlink()
        after = alias.stat()
        return before.st_nlink, after.st_nlink, alias.read_text()


class InodeTriage(unittest.TestCase):
    def test_capacity_signals(self):
        self.assertEqual(diagnose(300_000, 0), "inode exhaustion")
        self.assertEqual(diagnose(0, 20), "block exhaustion")
        self.assertEqual(diagnose(0, 0), "both exhausted")
        self.assertEqual(diagnose(10, 20), "capacity available; check quota and mount")

    def test_unlink_one_name_preserves_data(self):
        self.assertEqual(link_demo(), (2, 1, "demo"))


if __name__ == "__main__":
    unittest.main()
