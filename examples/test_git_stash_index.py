"""A disposable Git lab: the same recovered bytes can have a different index."""
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest


class StashIndexTest(unittest.TestCase):
    def test_restore_staging_is_a_separate_choice(self):
        with TemporaryDirectory(prefix="training-git-stash-") as folder:
            root = Path(folder)
            repo = root / "repo"
            repo.mkdir()
            empty_config = root / "gitconfig"
            empty_config.touch()
            env = {key: value for key, value in os.environ.items()
                   if not key.upper().startswith("GIT_")}
            env.update(GIT_CONFIG_GLOBAL=str(empty_config), GIT_CONFIG_NOSYSTEM="1",
                       GIT_TERMINAL_PROMPT="0", GIT_ALLOW_PROTOCOL="file")

            def git(*args, cwd=repo):
                result = subprocess.run(["git", *args], cwd=cwd, env=env, timeout=15,
                                        capture_output=True, encoding="utf-8")
                self.assertEqual(result.returncode, 0, f"{args!r}: {result.stderr}")
                return result.stdout.rstrip("\n")

            git("init", "-b", "main")
            git("config", "--local", "user.name", "Training Lab")
            git("config", "--local", "user.email", "training@example.invalid")
            git("config", "--local", "core.autocrlf", "false")
            path = repo / "route.txt"
            path.write_bytes(b"queue=baseline\n")
            git("add", "--", "route.txt")
            git("commit", "-m", "Baseline")
            baseline = git("rev-parse", "HEAD")

            path.write_bytes(b"queue=reviewed\n")
            git("add", "--", "route.txt")
            path.write_bytes(b"queue=reviewed\nexperiment=on\n")
            (repo / "local-notes.txt").write_bytes(b"private scratch\n")
            self.assertIn("MM route.txt", git("status", "--short").splitlines())
            git("stash", "push", "-m", "save routing boundary", "--", "route.txt")
            saved = git("rev-parse", "stash@{0}")
            self.assertEqual(git("status", "--short"), "?? local-notes.txt")
            self.assertEqual(path.read_bytes(), b"queue=baseline\n")

            # Both detached worktrees start at the same immutable base and share
            # the stash ref; each gets its own working files and index.
            plain, indexed = root / "plain", root / "indexed"
            for worktree in (plain, indexed):
                git("worktree", "add", "--detach", str(worktree), baseline)
            git("stash", "apply", saved, cwd=plain)
            git("stash", "apply", "--index", saved, cwd=indexed)

            for worktree in (plain, indexed):
                self.assertEqual((worktree / "route.txt").read_bytes(),
                                 b"queue=reviewed\nexperiment=on\n")
                self.assertEqual(git("rev-parse", "HEAD", cwd=worktree), baseline)
                self.assertFalse((worktree / "local-notes.txt").exists())

            self.assertEqual(git("status", "--short", cwd=plain), " M route.txt")
            self.assertEqual(git("show", ":route.txt", cwd=plain), "queue=baseline")
            self.assertEqual(git("status", "--short", cwd=indexed), "MM route.txt")
            self.assertEqual(git("show", ":route.txt", cwd=indexed), "queue=reviewed")
            self.assertIn("+experiment=on", git("diff", "--", "route.txt", cwd=indexed))
            self.assertNotIn("experiment=", git("diff", "--cached", "--", "route.txt",
                                                 cwd=indexed))
            self.assertEqual(git("rev-parse", "stash@{0}"), saved)


if __name__ == "__main__":
    unittest.main()
