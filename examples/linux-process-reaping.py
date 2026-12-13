"""Observe an owned, stopped process become a zombie and then reap it on Linux."""

import os
import signal
import subprocess
import sys
import time


def require(condition, explanation):
    if not condition:
        raise RuntimeError(explanation)


def wait_event(pid, event):
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        info = os.waitid(os.P_PID, pid, event | os.WNOHANG | os.WNOWAIT)
        if info is not None:
            return info
        time.sleep(0.01)
    raise TimeoutError("The fixture did not reach the expected child state")


def process_state(pid):
    fields = subprocess.run(
        ["ps", "-p", str(pid), "-o", "pid=,ppid=,stat="],
        check=True, stdout=subprocess.PIPE, text=True, timeout=5,
    ).stdout.split()
    require(len(fields) == 3, "Expected exactly one process row")
    require((int(fields[0]), int(fields[1])) == (pid, os.getpid()),
            "Expected the fixture PID and its real parent")
    return fields[2][0]


def main():
    if sys.platform != "linux":
        print("Use Linux with Python 3.10+ and procps.", file=sys.stderr)
        return 77

    signal.signal(signal.SIGCHLD, signal.SIG_DFL)
    pid = os.fork()
    if pid == 0:
        try:
            # Block only in the child, before its stop signal provides a handshake.
            signal.pthread_sigmask(signal.SIG_BLOCK, {signal.SIGTERM})
            os.kill(os.getpid(), signal.SIGSTOP)
            received = signal.sigwait({signal.SIGTERM})
            os._exit(23 if received == signal.SIGTERM else 1)
        except BaseException:
            os._exit(1)

    reaped = False
    try:
        stopped = wait_event(pid, os.WSTOPPED)
        require(stopped.si_code == os.CLD_STOPPED and stopped.si_status == signal.SIGSTOP,
                "Expected a stopped, live child")
        require(process_state(pid) == "T", "Expected ps to report a stopped child")
        print("T: child is stopped; its own code has not exited.")

        os.kill(pid, signal.SIGTERM)
        os.kill(pid, signal.SIGCONT)
        exited = wait_event(pid, os.WEXITED)
        require(exited.si_code == os.CLD_EXITED and exited.si_status == 23,
                "Expected the fixture to consume TERM and exit with its marker")
        require(process_state(pid) == "Z", "Expected ps to report an unreaped zombie")
        os.kill(pid, 0)
        require(process_state(pid) == "Z", "Signal 0 did not reap the zombie")
        print("Z: child exited; signal 0 still succeeds, but the child cannot run.")

        reaped_pid, status = os.waitpid(pid, 0)
        reaped = True
        require(reaped_pid == pid and os.WIFEXITED(status) and os.WEXITSTATUS(status) == 23,
                "Expected waitpid to reap the fixture and read its exit code")
        try:
            os.waitpid(pid, os.WNOHANG)
        except ChildProcessError:
            print("Reaped: exit 23 collected; no waitable child remains.")
        else:
            raise RuntimeError("Expected a second wait to report no such child")
    finally:
        if not reaped:
            try:
                os.kill(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            os.waitpid(pid, 0)
    return 0


if __name__ == "__main__":
    sys.exit(main())
