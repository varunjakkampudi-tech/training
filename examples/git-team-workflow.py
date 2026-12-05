"""Practice Git safely in a disposable synthetic repository; no remote or network."""

import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory


def check(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def exercise(root):
    repo = root / "ticket-sandbox"
    repo.mkdir()
    # Ignore inherited Git repository overrides and user config/hooks for repeatability.
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
    isolated_config = root / "gitconfig"
    isolated_config.touch()
    env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=str(isolated_config))

    def run(*args, expected=0):
        result = subprocess.run(
            ["git", *args], cwd=repo, env=env, capture_output=True, text=True, check=False
        )
        check(result.returncode == expected, f"git {args}: {result.stderr or result.stdout}")
        return result.stdout.strip()

    route = repo / "routing.txt"

    def write(value):
        route.write_text(value, encoding="utf-8")

    def commit(message):
        run("add", "--", "routing.txt")
        run("commit", "-m", message)
        return run("rev-parse", "HEAD")

    run("init", "-b", "main", ".")
    run("config", "user.name", "Ticket Lab")
    run("config", "user.email", "lab@example.invalid")
    run("config", "core.autocrlf", "false")
    write("urgent=triage\n")
    baseline = commit("Add default routing")
    run("switch", "-c", "feature")
    write("urgent=on-call\n")
    commit("Send urgent tickets to on-call")
    run("switch", "main")
    write("urgent=triage-and-audit\n")
    release = commit("Send urgent tickets to audit")
    run("switch", "feature")
    run("merge", "--no-edit", "main", expected=1)
    check(run("diff", "--name-only", "--diff-filter=U") == "routing.txt", "Expected a single unresolved conflict")
    write("urgent=on-call-and-audit\n")
    resolved = commit("Merge main and preserve audit plus on-call")
    check(len(run("show", "-s", "--format=%P", resolved).split()) == 2, "Resolution must be a two-parent merge")
    run("switch", "main")
    run("merge", "--ff-only", "feature")
    check(run("rev-parse", "HEAD") == resolved, "Promotion must preserve the reviewed revision")

    # A later faulty single-parent change is safe to revert publicly.
    stable = route.read_text(encoding="utf-8")
    write("urgent=drop\n")
    faulty = commit("Introduce synthetic routing regression")
    run("revert", "--no-edit", faulty)
    check(route.read_text(encoding="utf-8") == stable, "Revert must restore the previous behavior")
    check(run("status", "--porcelain") == "", "Lab should end with a clean checkout")
    for revision in (baseline, release, resolved, faulty):
        run("merge-base", "--is-ancestor", revision, "HEAD")
    print("PASS: conflict resolved, reviewed SHA preserved, regression reverted, history retained.")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="training-git-lab-") as temp:
        exercise(Path(temp))
