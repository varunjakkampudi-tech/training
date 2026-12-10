"""Exercise Git commands against isolated temporary repositories and one file remote."""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from command_workshop_env import workshop_env


def verify(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    with TemporaryDirectory(prefix="training-git-commands-") as directory:
        root = Path(directory)
        env = workshop_env(root)
        config = root / "empty.gitconfig"
        config.touch()
        env.update(GIT_CONFIG_GLOBAL=str(config), GIT_CONFIG_NOSYSTEM="1",
                   GIT_ALLOW_PROTOCOL="file", GIT_TERMINAL_PROMPT="0")

        def git(where, *args, ok=True):
            result = subprocess.run(
                ["git", "-c", "user.name=Training", "-c",
                 "user.email=training@example.invalid", "-c", "commit.gpgSign=false",
                 "-c", "tag.gpgSign=false", "-c", "core.hooksPath=" + str(root / "no-hooks"),
                 *args], cwd=where, env=env, text=True, capture_output=True, timeout=20,
            )
            if ok and result.returncode:
                raise RuntimeError(f"{args[0]} failed: {result.stderr.strip()}")
            return result.stdout.strip() if ok else result

        def write(where, filename, value):
            (where / filename).write_text(value + "\n", encoding="utf-8")

        team, bare, peer = root / "team", root / "remote.git", root / "peer"
        git(root, "init", "-b", "main", str(team))
        git(root, "init", "--bare", "-b", "main", str(bare))
        write(team, "ticket.txt", "rule=v1")
        verify(git(team, "status", "--short") == "?? ticket.txt", "Untracked file missing")
        git(team, "add", "--", "ticket.txt")
        verify(git(team, "status", "--short") == "A  ticket.txt", "Staged file missing")
        git(team, "commit", "-m", "Add ticket rule")
        baseline = git(team, "rev-parse", "HEAD")
        verify("Add ticket rule" in git(team, "log", "-1", "--oneline"), "Log missed baseline")
        git(team, "remote", "add", "origin", str(bare))
        git(team, "push", "origin", "HEAD:refs/heads/main")
        git(root, "clone", "--no-local", str(bare), str(peer))
        verify(git(peer, "rev-parse", "HEAD") == baseline, "Wrong cloned revision")

        write(team, "ticket.txt", "rule=v2")
        git(team, "add", "--", "ticket.txt")
        verify("+rule=v2" in git(team, "diff", "--cached", "--", "ticket.txt"), "Wrong index")
        git(team, "reset", "--", "ticket.txt")
        verify(not git(team, "diff", "--cached"), "Reset did not unstage")
        verify("+rule=v2" in git(team, "diff", "--", "ticket.txt"), "Reset lost working content")
        git(team, "stash", "push", "-m", "paused draft", "--", "ticket.txt")
        verify(not git(team, "status", "--short"), "Stash left fixture dirty")
        verify("paused draft" in git(team, "stash", "list"), "Missing stash")
        git(team, "stash", "apply", "stash@{0}")
        verify("+rule=v2" in git(team, "diff", "--", "ticket.txt"), "Stash apply lost draft")
        verify("paused draft" in git(team, "stash", "list"), "Apply dropped its recovery entry")
        git(team, "add", "--", "ticket.txt")
        git(team, "commit", "-m", "Update ticket rule")
        published = git(team, "rev-parse", "HEAD")
        git(team, "push", "origin", "HEAD:refs/heads/main")
        git(peer, "fetch", "origin")
        verify(git(peer, "rev-parse", "HEAD") == baseline, "Fetch moved current branch")
        verify(git(peer, "rev-parse", "origin/main") == published, "Fetch did not refresh origin")
        git(peer, "pull", "--ff-only")
        verify(git(peer, "rev-parse", "HEAD") == published, "Pull did not fast-forward")

        git(team, "branch", "topic", baseline)
        verify(git(team, "branch", "--show-current") == "main", "Branch unexpectedly switched")
        git(team, "switch", "topic")
        write(team, "release.txt", "fix=ship")
        git(team, "add", "--", "release.txt")
        git(team, "commit", "-m", "Release fix")
        before_replay = git(team, "rev-parse", "HEAD")
        git(team, "rebase", "main")
        fix = git(team, "rev-parse", "HEAD")
        verify(fix != before_replay and git(team, "rev-parse", "HEAD^") == published,
               "Rebase did not replay topic")
        git(team, "checkout", "main")
        verify(git(team, "branch", "--show-current") == "main", "Checkout did not switch")
        git(team, "merge", "--ff-only", "topic")
        verify(git(team, "rev-parse", "HEAD") == fix, "Merge did not fast-forward")

        git(team, "push", "origin", "HEAD:refs/heads/release-fix")
        git(peer, "fetch", "origin", "refs/heads/release-fix")
        verify(git(peer, "rev-parse", "FETCH_HEAD") == fix, "Wrong maintenance source")
        git(peer, "switch", "-c", "maintenance", baseline)
        write(peer, "policy.txt", "maintenance=yes")
        git(peer, "add", "--", "policy.txt")
        git(peer, "commit", "-m", "Maintenance policy")
        git(peer, "cherry-pick", fix)
        picked = git(peer, "rev-parse", "HEAD")
        verify(picked != fix and git(peer, "show", "HEAD:release.txt") == "fix=ship",
               "Cherry-pick failed to replay the exact fix")
        verify(git(peer, "show", "HEAD:ticket.txt") == "rule=v1", "Unrelated patch leaked in")
        git(peer, "tag", "-a", "lab-v1", "-m", "Ticket lab release", "HEAD")
        verify(git(peer, "rev-parse", "lab-v1^{commit}") == picked, "Tag targets wrong revision")
        git(peer, "revert", "--no-edit", picked)
        verify(not (peer / "release.txt").exists(), "Inverse did not remove the added file")
        verify(git(peer, "rev-parse", "HEAD^") == picked, "Inverse rewrote shared ancestry")
        verify(git(peer, "rev-parse", "lab-v1^{commit}") == picked, "Tag moved after revert")
        print("PASS: snapshots, stash/reset, local push/fetch/pull, branch/checkout, replay/tag/revert.")


if __name__ == "__main__":
    main()
