"""Reproduce one exact and one inconclusive Git bisection in throwaway repos."""
import json
import os
import re
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory


def git(repo, *args, check=True):
    env = {name: value for name, value in os.environ.items() if not name.upper().startswith("GIT_")}
    env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull, LC_ALL="C")
    return subprocess.run(
        ["git", "-c", "user.name=Training", "-c", "user.email=training@example.invalid",
         "-c", "commit.gpgSign=false", *args], cwd=repo, text=True,
        encoding="utf-8", capture_output=True, check=check, env=env,
    )


def classify(policy):
    """Return the bisect status for the incident: a 2-unit order must be allowed."""
    if policy == {"legacy_limit": 3}:
        return 125  # This probe deliberately cannot interpret the old model.
    units = policy.get("maximum_units")
    if type(units) is not int or units < 0:
        return 128  # Unexpected fixture/problem must abort rather than blame a commit.
    return 0 if units >= 2 else 1


def probe():
    try:
        blob = git(Path.cwd(), "show", "BISECT_HEAD:policy.json").stdout
        policy = json.loads(blob)
        if not isinstance(policy, dict):
            return 128
        return classify(policy)
    except (subprocess.CalledProcessError, ValueError) as error:
        print(error, file=sys.stderr)
        return 128


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def history(repo, skipped):
    template = repo.parent / "empty-template"
    template.mkdir(exist_ok=True)
    git(repo, "init", "--quiet", "--initial-branch=main", f"--template={template}")
    policies = [
        {"maximum_units": 3, "note": "initial"},
        {"maximum_units": 3, "note": "metadata only"},
        {"legacy_limit": 3} if skipped else {"maximum_units": 4},
        {"maximum_units": 1, "note": "new limit"},
        {"maximum_units": 1, "note": "deployed"},
    ]
    commits = []
    for i, policy in enumerate(policies):
        (repo / "policy.json").write_text(json.dumps(policy) + "\n", encoding="utf-8")
        git(repo, "add", "--", "policy.json")
        git(repo, "commit", "--quiet", "-m", f"Ticket policy revision {i + 1}")
        commits.append(git(repo, "rev-parse", "HEAD").stdout.strip())
    return commits


def verify(repo, skipped):
    commits = history(repo, skipped)
    original = commits[-1]
    for revision, status in ((commits[0], 0), (original, 1)):
        data = json.loads(git(repo, "show", f"{revision}:policy.json").stdout)
        require(classify(data) == status, "An incident endpoint was not reproducible")
    git(repo, "bisect", "start", "--no-checkout", original, commits[0])
    try:
        result = git(repo, "bisect", "run", sys.executable, str(Path(__file__).resolve()),
                     "--probe", check=False)
        log = git(repo, "bisect", "log").stdout
        if skipped:
            require(result.returncode != 0, "A skipped boundary cannot yield one culprit")
            candidates = set(re.findall(r"^# possible first '?bad'? commit: \[([0-9a-f]+)\]", log,
                                        flags=re.MULTILINE))
            require(candidates == set(commits[2:4]), f"Unexpected candidate set: {log}")
            print("INCONCLUSIVE: the skipped revision and its bad successor are both candidates")
        else:
            culprit = git(repo, "rev-parse", "refs/bisect/bad").stdout.strip()
            require(result.returncode == 0 and culprit == commits[3], result.stdout + result.stderr)
            print("EXACT: proven first bad revision 4 of 5")
    finally:
        git(repo, "bisect", "reset")
    require(git(repo, "rev-parse", "HEAD").stdout.strip() == original, "HEAD moved")
    require(git(repo, "symbolic-ref", "--short", "HEAD").stdout.strip() == "main", "Branch changed")
    require(not git(repo, "status", "--porcelain").stdout, "Worktree changed")
    require(git(repo, "rev-parse", "--verify", "BISECT_HEAD", check=False).returncode != 0,
            "Bisect state was not cleared")


def main():
    with TemporaryDirectory(prefix="training-bisect-") as folder:
        for name, skipped in (("exact", False), ("skipped", True)):
            repo = Path(folder) / name
            repo.mkdir()
            verify(repo, skipped)
    print("PASS: each disposable repository retained its original branch and a clean worktree")


if __name__ == "__main__":
    if sys.argv[1:] == ["--probe"]:
        sys.exit(probe())
    main()
