"""Check the exact requested command list and same-guide anchors, not mastery."""
import re
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch
from pathlib import Path

from command_workshop_env import workshop_env

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = {
    "git": ("git-team-workflows.html",
            "init clone status add commit push pull fetch branch switch checkout "
            "merge rebase log diff stash reset revert cherry-pick tag"),
    "linux": ("linux.html",
              "ls cd pwd mkdir touch cp mv rm cat less grep find chmod chown ps top kill df du ssh"),
}


class CommandCoverage(unittest.TestCase):
    def test_linux_workshops_have_exact_environment_allowlist(self):
        with TemporaryDirectory() as directory, patch("command_workshop_env.sys.platform", "linux"):
            root = Path(directory)
            home = root / "home"
            self.assertEqual(workshop_env(root), {
                "PATH": "/usr/bin:/bin",
                "HOME": str(home),
                "XDG_CONFIG_HOME": str(home / ".config"),
                "XDG_CACHE_HOME": str(home / ".cache"),
                "LC_ALL": "C",
                "TERM": "dumb",
                "LESSSECURE": "1",
                "LESSHISTFILE": "-",
                "LESSKEYIN": "/dev/null",
            })
            self.assertTrue((home / ".config").is_dir())
            self.assertTrue((home / ".cache").is_dir())

    def test_order_and_unique_evidence_anchors(self):
        source = (ROOT / "GIT-LINUX-COMMAND-COVERAGE.md").read_text(encoding="utf-8")
        pairs = re.findall(r"^\s*- \[([a-z-]+)\]\(\./([^)\s]+)\)$", source, re.MULTILINE)
        expected_pairs = []
        for category, (page, words) in REQUIRED.items():
            text = (ROOT / page).read_text(encoding="utf-8")
            self.assertIn(f'href="#{category}-command-workshops"', text)
            for command in words.split():
                fragment = f"{category}-cmd-{command}"
                expected_pairs.append((command, f"{page}#{fragment}"))
                self.assertEqual(text.count(f'id="{fragment}"'), 1)
                self.assertRegex(text, f'id="{fragment}"><code>{command}</code></dt>'
                                       r'<dd><p><code>[^<]+</code></p><p>[^<]{40,}')
        self.assertEqual(pairs, expected_pairs)


if __name__ == "__main__":
    unittest.main()
