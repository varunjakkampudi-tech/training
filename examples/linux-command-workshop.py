"""Check Linux command concepts in owned temporary files and an owned child only."""
from pathlib import Path
import os
import shutil
import stat
import subprocess
from tempfile import TemporaryDirectory

from command_workshop_env import workshop_env


def verify(condition, message):
    if not condition:
        raise RuntimeError(message)


def command(root, env, *args, expected=0, input_text=None):
    result = subprocess.run(
        args, cwd=root, text=True, capture_output=True, input=input_text,
        env=env, timeout=15,
    )
    verify(result.returncode == expected,
           f"{args[0]} returned {result.returncode}, expected {expected}: {result.stderr.strip()}")
    return result.stdout


def main():
    with TemporaryDirectory(prefix="training-linux-commands-") as directory:
        root = Path(directory)
        env = workshop_env(root)
        child_dir = root / "space dir"
        command(root, env, "mkdir", "-p", "--", str(child_dir))
        where = command(root, env, "bash", "--noprofile", "--norc", "-c",
                        'cd -- "$1" && pwd -P', "training", str(child_dir))
        verify(Path(where.strip()) == child_dir.resolve(), "Wrong physical path")
        log = child_dir / "run.log"
        command(root, env, "touch", "--", str(log))
        verify(log.stat().st_size == 0, "touch did not create an empty file")
        log.write_text("INFO started\nERROR sample\n", encoding="utf-8")
        verify("run.log" in command(child_dir, env, "ls", "-la", "--", "."), "Missing listed file")
        verify(command(root, env, "cat", "--", str(log)) == "INFO started\nERROR sample\n", "Bad log")
        if shutil.which("less", path=env["PATH"]):
            verify("ERROR sample" in command(root, env, "less", "--", str(log)), "Pager input missing")
            print("Less control: redirected output only; use an interactive terminal for /ERROR and q.")
        else:
            print("Less: not installed; interactive paging remains a manual exercise.")
        copied, renamed = child_dir / "run.copy", child_dir / "run.saved"
        command(root, env, "cp", "-i", "--", str(log), str(copied))
        verify(copied.read_bytes() == log.read_bytes(), "Copy differs")
        command(root, env, "mv", "-i", "--", str(copied), str(renamed))
        verify(not copied.exists() and renamed.is_file(), "Move did not rename")
        command(root, env, "rm", "-i", "--", str(renamed), input_text="n\n")
        verify(renamed.is_file(), "Declined deletion removed a fixture")
        command(root, env, "rm", "-i", "--", str(renamed), input_text="y\n")
        verify(not renamed.exists() and log.is_file(), "Single-file delete affected wrong paths")
        verify(command(root, env, "grep", "-nF", "--", "ERROR", str(log)).strip() == "2:ERROR sample",
               "Wrong grep match or line number")
        command(root, env, "grep", "-nF", "--", "MISSING", str(log), expected=1)
        command(root, env, "grep", "-nF", "--", "ERROR", str(root / "missing"), expected=2)
        verify(command(root, env, "find", str(root), "-type", "f", "-name", "*.log", "-print").splitlines()
               == [str(log)], "Scoped find returned an unexpected path")
        command(root, env, "chmod", "u=rw,go=", "--", str(log))
        verify(stat.S_IMODE(log.stat().st_mode) == 0o600, "Permissions were not restricted")
        ownership = f"{os.getuid()}:{os.getgid()}"
        command(root, env, "chown", "--", ownership, str(log))
        verify((log.stat().st_uid, log.stat().st_gid) == (os.getuid(), os.getgid()),
               "Unexpected fixture ownership")

        with subprocess.Popen(["sleep", "30"], cwd=root, env=env) as process:
            try:
                pid = str(process.pid)
                verify("sleep" in command(root, env, "ps", "-p", pid, "-o", "pid=,ppid=,stat=,comm="),
                       "Expected child missing from ps")
                verify("sleep" in command(root, env, "top", "-b", "-n", "1", "-p", pid),
                       "Expected child missing from top")
                command(root, env, "kill", "-TERM", pid)
                verify(process.wait(timeout=5) == -15, "Owned child did not terminate on TERM")
            finally:
                if process.poll() is None:
                    process.terminate()
                    process.wait(timeout=5)
        verify("Filesystem" in command(root, env, "df", "-h", "--", str(root)), "No filesystem summary")
        verify(str(root) in command(root, env, "du", "-sh", "--", str(root)), "No directory summary")
        settings = command(root, env, "ssh", "-G", "-F", "/dev/null", "-o", "StrictHostKeyChecking=yes",
                           "-p", "2222", "student@example.invalid").splitlines()
        for line in ("hostname example.invalid", "port 2222", "user student"):
            verify(line in settings, f"Missing effective SSH setting: {line}")
        verify(any(line in settings for line in ("stricthostkeychecking yes", "stricthostkeychecking true")),
               "Host-key checking should not be weakened")
        print("PASS: paths, one-file safety, grep outcomes, own process, capacity views and offline SSH.")


if __name__ == "__main__":
    main()
