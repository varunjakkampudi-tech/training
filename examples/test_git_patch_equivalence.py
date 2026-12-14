"""Compare the same reviewed patch on two disposable Git branches."""
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest


class PatchEquivalence(unittest.TestCase):
    def test_backport_diff_matches_but_release_snapshot_differs(self):
        with TemporaryDirectory() as work:
            repo = Path(work) / "repo"
            repo.mkdir()
            template = Path(work) / "template"
            template.mkdir()
            env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
            env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull, LC_ALL="C")

            def git(*args, feed=None):
                return subprocess.run(
                    ["git", "-c", "user.name=Training", "-c", "user.email=training@example.invalid",
                     "-c", "commit.gpgSign=false", *args], cwd=repo, env=env, input=feed,
                    capture_output=True, check=True, timeout=20,
                ).stdout

            def patch_id(commit):
                patch = git("show", "--no-ext-diff", "--format=", commit)
                return git("patch-id", "--stable", feed=patch).split()[0]

            git("init", "--initial-branch=main", f"--template={template}")
            (repo / "retry.txt").write_bytes(b"attempts=1\n")
            git("add", "retry.txt")
            git("commit", "-m", "Initial settings")
            git("branch", "release")
            (repo / "retry.txt").write_bytes(b"attempts=3\n")
            git("commit", "-am", "Retry transient errors")
            source = git("rev-parse", "HEAD").strip().decode()
            git("switch", "release")
            (repo / "release.txt").write_bytes(b"release-only compatibility setting\n")
            git("add", "release.txt")
            git("commit", "-m", "Record release compatibility")
            git("cherry-pick", "-x", source)
            self.assertNotEqual(git("rev-parse", "HEAD").strip().decode(), source)
            self.assertEqual(patch_id(source), patch_id("HEAD"))
            self.assertNotEqual(git("rev-parse", f"{source}^{{tree}}"), git("rev-parse", "HEAD^{tree}"))
            (repo / "retry.txt").write_bytes(b"attempts=5\n")
            git("commit", "-am", "Try a different retry budget")
            self.assertNotEqual(patch_id(source), patch_id("HEAD"))
