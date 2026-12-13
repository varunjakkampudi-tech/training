"""Verify a clean cherry-pick can omit a behavioral prerequisite."""
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


class BackportDependencyTest(unittest.TestCase):
    def test_clean_pick_is_not_a_release_behavior_check(self):
        with TemporaryDirectory(prefix="training-backport-") as folder:
            root = Path(folder)
            repo = root / "repo"
            repo.mkdir()
            config = root / "empty-gitconfig"
            config.touch()
            env = {key: value for key, value in os.environ.items()
                   if not key.upper().startswith("GIT_")}
            env.update(GIT_CONFIG_GLOBAL=str(config), GIT_CONFIG_NOSYSTEM="1",
                       GIT_ALLOW_PROTOCOL="file", GIT_TERMINAL_PROMPT="0")

            def git(*args):
                result = subprocess.run(["git", *args], cwd=repo, env=env,
                                        capture_output=True, encoding="utf-8", timeout=15)
                self.assertEqual(result.returncode, 0, f"{args!r}: {result.stderr}")
                return result.stdout.rstrip("\n")

            def commit(message, files):
                for name, contents in files.items():
                    (repo / name).write_bytes(contents.encode("utf-8"))
                git("add", "--", *files)
                git("commit", "-m", message)
                return git("rev-parse", "HEAD")

            def route(raw):
                result = subprocess.run([sys.executable, "-B", "router.py", raw], cwd=repo,
                                        capture_output=True, encoding="utf-8", timeout=15)
                self.assertEqual(result.returncode, 0, result.stderr)
                return result.stdout.strip()

            git("init", "-b", "main")
            git("config", "--local", "user.name", "Training Lab")
            git("config", "--local", "user.email", "training@example.invalid")
            git("config", "--local", "core.autocrlf", "false")
            commit("Initial routing", {
                "policy.py": "def normalize(raw):\n    return raw\n",
                "router.py": "import sys\nfrom policy import normalize\n"
                             "print('dispatch' if normalize(sys.argv[1]) == 'standard' "
                             "else 'manual')\n",
            })
            git("branch", "release")
            prerequisite = commit("Normalize routing inputs", {
                "policy.py": "def normalize(raw):\n    return raw.strip().lower()\n",
            })
            fix = commit("Dispatch priority tickets", {
                "router.py": "import sys\nfrom policy import normalize\n"
                             "print('dispatch' if normalize(sys.argv[1]) in "
                             "{'standard', 'priority'} else 'manual')\n",
            })
            self.assertEqual(route(" Priority "), "dispatch")

            git("switch", "release")
            release = commit("Describe maintenance window", {
                "WINDOW.txt": "maintenance window: Sunday\n",
            })
            git("switch", "-c", "fix-only")
            git("cherry-pick", "-x", fix)
            self.assertEqual(git("status", "--porcelain"), "")
            self.assertNotEqual(git("rev-parse", "HEAD"), fix)
            self.assertIn(f"(cherry picked from commit {fix})", git("log", "-1", "--format=%B"))
            self.assertEqual(git("show", f"{fix}:router.py"), git("show", "HEAD:router.py"))
            self.assertEqual(route("priority"), "dispatch")
            self.assertEqual(route(" Priority "), "manual")  # Clean pick; failed behavior.

            git("switch", "-c", "dependency-first", release)
            git("cherry-pick", "-x", prerequisite, fix)
            self.assertEqual(git("status", "--porcelain"), "")
            self.assertEqual(route(" Priority "), "dispatch")
            self.assertEqual(route("unknown"), "manual")
            self.assertEqual((repo / "WINDOW.txt").read_bytes(),
                             b"maintenance window: Sunday\n")
            self.assertEqual(git("rev-parse", "release"), release)


if __name__ == "__main__":
    unittest.main()
