"""Verify working tree, index, HEAD and bare remote with disposable Git repositories."""
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest


class SnapshotBoundaryTest(unittest.TestCase):
    def test_staging_commit_push_and_fetch_have_distinct_boundaries(self):
        with TemporaryDirectory(prefix="training-git-snapshots-") as folder:
            root = Path(folder)
            config = root / "gitconfig"
            config.touch()
            env = {key: value for key, value in os.environ.items()
                   if not key.upper().startswith("GIT_")}
            env.update(GIT_CONFIG_GLOBAL=str(config), GIT_CONFIG_NOSYSTEM="1",
                       GIT_TERMINAL_PROMPT="0", GIT_ALLOW_PROTOCOL="file")

            def git(repo, *args):
                result = subprocess.run(["git", *args], cwd=repo, env=env,
                                        timeout=15, capture_output=True, text=True,
                                        encoding="utf-8", errors="replace", check=False)
                self.assertEqual(result.returncode, 0, repr(args) + ": " + result.stderr)
                return result.stdout.strip()

            writer = root / "writer"
            bare = root / "bare"
            peer = root / "peer"
            path = "routing.txt"
            git(root, "init", "--bare", "-b", "main", str(bare))
            git(root, "clone", str(bare), str(writer))
            for key, value in (("user.name", "Training Lab"),
                               ("user.email", "training@example.invalid"),
                               ("core.autocrlf", "false")):
                git(writer, "config", "--local", key, value)

            file = writer / path
            file.write_bytes(b"queue=baseline\n")
            git(writer, "add", "--", path)
            git(writer, "commit", "-m", "Record baseline")
            git(writer, "push", "-u", "origin", "main")
            initial = git(writer, "rev-parse", "HEAD")
            git(root, "clone", str(bare), str(peer))
            self.assertEqual(git(peer, "rev-parse", "origin/main"), initial)

            file.write_bytes(b"queue=staged\n")
            git(writer, "add", "--", path)
            file.write_bytes(b"queue=working\n")
            self.assertEqual(git(writer, "status", "--porcelain=v1"), "MM " + path)
            self.assertIn("+queue=working", git(writer, "diff", "--", path).splitlines())
            self.assertIn("+queue=staged", git(writer, "diff", "--staged", "--", path).splitlines())
            self.assertEqual(git(writer, "show", ":" + path), "queue=staged")
            self.assertEqual(git(writer, "show", "HEAD:" + path), "queue=baseline")

            git(writer, "commit", "-m", "Record only the staged snapshot")
            committed = git(writer, "rev-parse", "HEAD")
            self.assertNotEqual(committed, initial)
            self.assertEqual(git(writer, "show", "HEAD:" + path), "queue=staged")
            self.assertEqual(file.read_bytes(), b"queue=working\n")
            self.assertEqual(git(bare, "rev-parse", "refs/heads/main"), initial)

            git(writer, "push", "origin", "main")
            self.assertEqual(git(bare, "rev-parse", "refs/heads/main"), committed)
            self.assertEqual(git(peer, "rev-parse", "origin/main"), initial)
            git(peer, "fetch", "origin")
            self.assertEqual(git(peer, "rev-parse", "origin/main"), committed)
            self.assertEqual(git(peer, "rev-parse", "HEAD"), initial)
            self.assertEqual((peer / path).read_bytes(), b"queue=baseline\n")
            git(peer, "merge", "--ff-only", "origin/main")
            self.assertEqual(git(peer, "rev-parse", "HEAD"), committed)
            self.assertEqual((peer / path).read_bytes(), b"queue=staged\n")
            self.assertEqual(git(peer, "status", "--porcelain=v1"), "")


if __name__ == "__main__":
    unittest.main(verbosity=2)
