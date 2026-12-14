"""Exercise divergence against a disposable bare file remote."""
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest


class DivergentRemoteTest(unittest.TestCase):
    def test_refusal_and_ordinary_push_after_reviewed_merge(self):
        with TemporaryDirectory(prefix="training-git-divergence-") as folder:
            root = Path(folder)
            remote, local, peer = (root / name for name in ("remote.git", "local", "peer"))
            config, template = root / "empty-config", root / "empty-template"
            config.touch()
            template.mkdir()
            env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
            env.update(GIT_CONFIG_GLOBAL=str(config), GIT_CONFIG_NOSYSTEM="1",
                       GIT_ALLOW_PROTOCOL="file", GIT_TERMINAL_PROMPT="0",
                       GIT_TEMPLATE_DIR=str(template), LC_ALL="C")

            def git(cwd, *args, code=0):
                result = subprocess.run(
                    ["git", *args], cwd=cwd, env=env, capture_output=True,
                    encoding="utf-8", errors="replace", timeout=15,
                )
                self.assertEqual(result.returncode, code, f"{args!r}: {result.stderr}")
                return result.stdout.strip()

            def commit(repo, name):
                (repo / name).write_bytes(name.encode("ascii") + b"\n")
                git(repo, "add", "--", name)
                git(repo, "commit", "-m", f"Add {name}")
                return git(repo, "rev-parse", "HEAD")

            def checkout_state(repo):
                return (git(repo, "rev-parse", "HEAD"), git(repo, "write-tree"),
                        git(repo, "status", "--porcelain"), sorted(
                            (p.name, p.read_bytes()) for p in repo.glob("*.txt")
                        ))

            git(root, "init", "--bare", "-b", "main", str(remote))
            git(root, "clone", remote.as_uri(), str(local))
            git(local, "config", "user.name", "Training Lab")
            git(local, "config", "user.email", "training@example.invalid")
            git(local, "config", "core.autocrlf", "false")
            base = commit(local, "base.txt")
            git(local, "push", "-u", "origin", "main")
            git(root, "clone", remote.as_uri(), str(peer))
            git(peer, "config", "user.name", "Training Peer")
            git(peer, "config", "user.email", "peer@example.invalid")
            git(peer, "config", "core.autocrlf", "false")
            local_tip = commit(local, "local.txt")
            remote_tip = commit(peer, "peer.txt")
            git(peer, "push", "origin", "main")
            before = checkout_state(local)
            self.assertEqual(git(local, "rev-parse", "origin/main"), base)
            git(local, "pull", "--ff-only", code=128)
            self.assertEqual(checkout_state(local), before)
            self.assertEqual(git(local, "rev-parse", "origin/main"), remote_tip)
            self.assertEqual(git(local, "merge-base", "HEAD", "origin/main"), base)
            self.assertEqual(git(local, "rev-list", "--left-right", "--count",
                                 "HEAD...origin/main").split(), ["1", "1"])
            git(local, "push", "origin", "main", code=1)
            self.assertEqual(checkout_state(local), before)
            self.assertEqual(git(remote, "rev-parse", "refs/heads/main"), remote_tip)
            git(remote, "cat-file", "-e", local_tip, code=1)

            git(local, "merge", "--no-edit", "origin/main")
            merged = git(local, "rev-parse", "HEAD")
            self.assertEqual(git(local, "rev-list", "--parents", "-n", "1", merged).split(),
                             [merged, local_tip, remote_tip])
            self.assertEqual(git(local, "status", "--porcelain"), "")
            for name in ("base.txt", "local.txt", "peer.txt"):
                self.assertEqual((local / name).read_bytes(), name.encode("ascii") + b"\n")
            git(local, "push", "origin", "main")
            self.assertEqual(git(remote, "rev-parse", "refs/heads/main"), merged)
            self.assertEqual(git(local, "rev-parse", "origin/main"), merged)
            git(remote, "cat-file", "-e", local_tip)
            git(peer, "pull", "--ff-only")
            self.assertEqual(checkout_state(peer), checkout_state(local))


if __name__ == "__main__":
    unittest.main()
