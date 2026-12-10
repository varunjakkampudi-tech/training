"""Optional lab: verify one disposable, unprivileged systemd user service."""
import argparse
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import uuid


def eventually(description, check, timeout=12):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            result = check()
            if result:
                return result
        except (FileNotFoundError, OSError):
            pass
        time.sleep(0.08)
    raise AssertionError(f"Timed out checking {description}")


def publish(path, value):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(value), encoding="utf-8")
    temp.replace(path)


def serve(root):
    """The listener and readiness are controlled independently by the verifier."""
    pid = os.getpid()
    release = json.loads((root / "release.json").read_text(encoding="utf-8"))
    publish(root / "pid.json", pid)
    while not (root / "bind").is_file():
        time.sleep(0.05)

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path != "/ready":
                self.send_error(404)
                return
            ready = release == "stable" and (root / "ready").is_file()
            msg = b"stable ready\n" if ready else f"{release} not ready\n".encode()
            self.send_response(200 if ready else 503)
            self.send_header("Content-Length", str(len(msg)))
            self.end_headers()
            self.wfile.write(msg)

        def log_message(self, *_):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        publish(root / "listen.json", {"pid": pid, "port": server.server_address[1]})
        server.serve_forever()


def tcp_listener_inodes(pid):
    # /proc/<pid>/net/tcp[6] is namespace-wide. Intersect its TCP LISTEN
    # rows with this PID's descriptor inodes, excluding journald/AF_UNIX sockets.
    proc = Path(f"/proc/{pid}")
    open_sockets = set()
    for desc in (proc / "fd").iterdir():
        try:
            target = os.readlink(desc)
        except FileNotFoundError:
            continue
        if target.startswith("socket:[") and target.endswith("]"):
            open_sockets.add(target[8:-1])
    listeners = set()
    for name in ("tcp", "tcp6"):
        table = proc / "net" / name
        if name == "tcp6" and not table.exists():
            continue
        for line in table.read_text(encoding="utf-8").splitlines()[1:]:
            fields = line.split()
            if fields[3] == "0A" and fields[9] in open_sockets:
                listeners.add(fields[9])
    return listeners


def unavailable(reason):
    print(f"Environment gate unverified: {reason}", file=sys.stderr)
    raise SystemExit(77)


def verify():
    if sys.platform != "linux" or os.getuid() == 0:
        unavailable("requires a non-root Linux account in a disposable systemd VM")
    if Path("/proc/1/comm").read_text(encoding="utf-8").strip() != "systemd":
        unavailable("PID 1 is not systemd")
    env = {**os.environ, "SYSTEMD_COLORS": "0", "SYSTEMD_PAGER": ""}
    runtime = Path(f"/run/user/{os.getuid()}")
    if not env.get("XDG_RUNTIME_DIR") and runtime.is_dir():
        env["XDG_RUNTIME_DIR"] = str(runtime)
    # systemctl --user uses the current account only, never the system manager.
    def run(*args, check=True):
        return subprocess.run(args, text=True, capture_output=True, env=env,
                              timeout=18, check=check)

    def ctl(*args, check=True):
        return run("systemctl", "--user", *args, check=check)

    try:
        manager = ctl("show", "--property=Version", "--value", check=False)
    except FileNotFoundError:
        unavailable("systemctl is not installed")
    if manager.returncode or not manager.stdout.strip():
        unavailable(f"no usable systemd user manager: {manager.stderr.strip()}")

    unit = f"training-service-{uuid.uuid4().hex}.service"
    with tempfile.TemporaryDirectory(prefix="training-systemd-") as folder:
        root = Path(folder).resolve()

        def unit_state():
            result = ctl("show", "--property=LoadState", "--property=ActiveState",
                         "--property=MainPID", unit,
                         check=False)
            return dict(line.split("=", 1) for line in result.stdout.splitlines() if "=" in line)

        def read(name):
            return json.loads((root / name).read_text(encoding="utf-8"))

        def active_pid():
            state = unit_state()
            if state.get("ActiveState") == "active":
                return int(state.get("MainPID", "0")) or None
            return None

        def listen_at(pid):
            info = read("listen.json")
            return info["port"] if info["pid"] == pid else None

        def accepting(port):
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=0.25):
                    return True
            except OSError:
                return False

        def response(port):
            conn = HTTPConnection("127.0.0.1", port, timeout=1)
            try:
                conn.request("GET", "/ready")
                reply = conn.getresponse()
                return reply.status, reply.read()
            finally:
                conn.close()

        print(f"Native systemd user-manager version: {manager.stdout.strip()}", flush=True)
        publish(root / "release.json", "stable")
        try:
            run("systemd-run", "--user", f"--unit={unit}", "--collect",
                "--service-type=exec", "--property=TimeoutStopSec=5s",
                "--", sys.executable, str(Path(__file__).resolve()), "--serve", str(root))
            first = eventually("the daemon PID matches MainPID", lambda:
                               active_pid() if read("pid.json") == active_pid() else None)
            if (root / "listen.json").exists() or tcp_listener_inodes(first):
                raise AssertionError("Listener started before the controlled bind gate")
            print("PASS active process before opening a listener", flush=True)
            (root / "bind").touch()
            port = eventually("the active instance's loopback listener", lambda: listen_at(first))
            eventually("the same process owns a TCP LISTEN socket", lambda:
                       tcp_listener_inodes(first) and accepting(port))
            if response(port) != (503, b"stable not ready\n"):
                raise AssertionError("Listening but not ready must return 503")
            (root / "ready").touch()
            if response(port) != (200, b"stable ready\n"):
                raise AssertionError("Ready instance must return 200")
            print("PASS listening (503) and readiness (200) are distinct", flush=True)

            def restart(previous):
                ctl("restart", unit)
                def replacement_pid():
                    current = active_pid()
                    return current if current not in (None, previous) else None
                pid = eventually("restart gives a new MainPID", replacement_pid)
                port = eventually("the restarted instance publishes its own port",
                                  lambda: listen_at(pid))
                if Path(f"/proc/{previous}").exists():
                    raise AssertionError("Restart did not retire the previous process")
                return pid, port

            publish(root / "release.json", "candidate")
            candidate, candidate_port = restart(first)
            if response(candidate_port) != (503, b"candidate not ready\n"):
                raise AssertionError("Active candidate must fail its health check")
            publish(root / "release.json", "stable")
            new, new_port = restart(candidate)
            if response(new_port) != (200, b"stable ready\n"):
                raise AssertionError("Reinstating the known-good configuration did not restore readiness")
            print("PASS unhealthy candidate rejected; rollback restored the known-good configuration",
                  flush=True)
            ctl("stop", unit)
            def inactive_or_collected():
                state = unit_state()
                return (state.get("LoadState") == "not-found" or
                        (state.get("ActiveState") == "inactive" and state.get("MainPID") == "0"))
            eventually("systemd reports inactive and no MainPID", inactive_or_collected)
            if Path(f"/proc/{new}").exists() or accepting(new_port):
                raise AssertionError("Stop must retire the process and close its listener")
            print("PASS restart replaced the PID; stop eliminated process and socket", flush=True)
        finally:
            ctl("stop", unit, check=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serve", type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.serve is None:
        verify()
    else:
        serve(args.serve)
