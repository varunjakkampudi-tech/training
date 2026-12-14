"""Verify recovery of a deleted local branch tip in a throwaway Git repository."""
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest


class ReflogRescue(unittest.TestCase):
    def test_head_log_recovers_unmerged_tip_without_rewriting_main(self):
        with TemporaryDirectory() as location:
            repo = Path(location) / "repo"
            template = Path(location) / "template"
            repo.mkdir()
            template.mkdir()
            env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
            env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull, LC_ALL="C")

            def git(*args, check=True):
                return subprocess.run(
                    ["git", "-c", "user.name=Training", "-c", "user.email=training@example.invalid",
                     "-c", "commit.gpgSign=false", "-c", "core.logAllRefUpdates=true", *args],
                    cwd=repo, env=env, text=True, encoding="utf-8", capture_output=True, check=check,
                )

            git("init", "--initial-branch=main", f"--template={template}")
            git("commit", "--allow-empty", "-m", "Initial project")
            main = git("rev-parse", "HEAD").stdout.strip()
            git("switch", "-c", "draft")
            (repo / "release-note.txt").write_text("Retain the retry explanation.\n", encoding="utf-8")
            git("add", "--", "release-note.txt")
            git("commit", "-m", "Explain retry behavior")
            wanted = git("rev-parse", "HEAD").stdout.strip()
            git("switch", "main")
            git("branch", "-D", "draft")
            self.assertNotEqual(git("show-ref", "--verify", "--quiet", "refs/heads/draft",
                                    check=False).returncode, 0)
            self.assertNotIn(wanted, git("rev-list", "--all").stdout.splitlines())
            candidates = git("reflog", "show", "--format=%H%x09%gs", "HEAD").stdout.splitlines()
            matches = [line.split("\t", 1)[0] for line in candidates
                       if line.endswith("\tcommit: Explain retry behavior")]
            self.assertEqual(matches, [wanted])
            recovered = matches[0]
            self.assertEqual(git("show", f"{recovered}:release-note.txt").stdout,
                             "Retain the retry explanation.\n")
            git("branch", "rescue/retry-note", recovered)
            self.assertEqual(git("rev-parse", "rescue/retry-note").stdout.strip(), wanted)
            self.assertIn(wanted, git("rev-list", "--all").stdout.splitlines())
            self.assertEqual(git("rev-parse", "HEAD").stdout.strip(), main)
            self.assertEqual(git("branch", "--show-current").stdout.strip(), "main")
            self.assertEqual(git("status", "--porcelain").stdout, "")


if __name__ == "__main__":
    unittest.main()
