"""Bounded automatic failover and rediscovery in a five-process loopback fixture."""

from collections import Counter
from contextlib import ExitStack, contextmanager
import os
from pathlib import Path
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep


GROUP = "training"
LOOPBACK = "127.0.0.1"


def choose_ports(count):
    with ExitStack() as reservations:
        sockets = [reservations.enter_context(socket.socket()) for _ in range(count)]
        for sock in sockets:
            sock.bind((LOOPBACK, 0))
        return [sock.getsockname()[1] for sock in sockets]


@contextmanager
def boot(server, scratch, port, *, extra=(), sentinel=False):
    node = scratch / str(port)
    node.mkdir()
    config = node / "redis.conf"
    config.write_text("\n".join([
        f"bind {LOOPBACK}",
        f"port {port}",
        "protected-mode yes",
        "daemonize no",
        'dir "."',
        'save ""',
        "appendonly no",
        *extra,
        "",
    ]), encoding="utf-8")
    command = [str(server), str(config)]
    if sentinel:
        command.append("--sentinel")
    with (node / "server.log").open("w", encoding="utf-8") as log:
        child = subprocess.Popen(command, cwd=node, stdout=log, stderr=subprocess.STDOUT)
        try:
            yield child
        finally:
            stop(child)


def stop(child):
    if child.poll() is None:
        child.terminate()
        try:
            child.wait(timeout=3)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait(timeout=3)


class Fixture:
    def __init__(self, cli, ports):
        self.cli = str(cli)
        self.ports = frozenset(ports)
        self.env = {key: value for key, value in os.environ.items() if not key.startswith("REDISCLI_")}

    def ask(self, port, *args, commands=None):
        if port not in self.ports:
            raise ValueError("Refusing a port not assigned to this loopback fixture.")
        child = subprocess.run(
            [self.cli, "--raw", "-e", "-h", LOOPBACK, "-p", str(port), *args],
            input=commands, text=True, capture_output=True, timeout=2.5, env=self.env,
        )
        if child.returncode:
            return None
        return child.stdout.strip().splitlines()

    def ready(self, port, child, *, deadline):
        def ping():
            lines = self.ask(port, "INFO", "server")
            return lines and f"process_id:{child.pid}" in lines

        eventually(ping, deadline=deadline, label=f"owned Redis process at port {port}")

    def discover(self, sentinels, data_nodes):
        candidates = Counter()
        for sentinel in sentinels:
            answer = self.ask(sentinel, "SENTINEL", "GET-MASTER-ADDR-BY-NAME", GROUP)
            if not answer or len(answer) != 2 or answer[0] != LOOPBACK or not answer[1].isdigit():
                continue
            candidate = int(answer[1])
            if candidate in data_nodes:
                candidates[candidate] += 1
        for port, votes in candidates.items():
            if votes >= 2:
                # An address reply is not proof the writable role is ready.
                role = self.ask(port, "ROLE")
                if role and role[0] == "master":
                    return port
        return None


def eventually(probe, *, deadline, label):
    while monotonic() < deadline:
        value = probe()
        if value and monotonic() <= deadline:
            return value
        sleep(0.04)
    raise AssertionError(f"Timed out waiting for {label}.")


def exercise(server, cli, scratch):
    primary, replica, *sentinels = choose_ports(5)
    nodes = (primary, replica)
    client = Fixture(cli, (*nodes, *sentinels))
    with ExitStack() as processes:
        old = processes.enter_context(boot(
            server, scratch, primary, extra=("repl-diskless-sync-delay 0",),
        ))
        client.ready(primary, old, deadline=monotonic() + 4)
        follower = processes.enter_context(boot(
            server, scratch, replica, extra=(f"replicaof {LOOPBACK} {primary}",),
        ))
        client.ready(replica, follower, deadline=monotonic() + 4)
        for port in sentinels:
            monitor = processes.enter_context(boot(server, scratch, port, extra=(
                f"sentinel monitor {GROUP} {LOOPBACK} {primary} 2",
                f"sentinel down-after-milliseconds {GROUP} 650",
                f"sentinel failover-timeout {GROUP} 4500",
                f"sentinel parallel-syncs {GROUP} 1",
            ), sentinel=True))
            client.ready(port, monitor, deadline=monotonic() + 4)

        def healthy():
            votes = [client.ask(port, "SENTINEL", "CKQUORUM", GROUP) or [] for port in sentinels]
            replicas = client.ask(replica, "INFO", "replication") or []
            return (all(reply and reply[0].startswith("OK 3 usable Sentinels") for reply in votes)
                    and "master_link_status:up" in replicas)

        eventually(healthy, deadline=monotonic() + 12, label="three Sentinels and connected replica")
        assert client.discover(sentinels, nodes) == primary
        same_socket = client.ask(primary, commands="CLIENT ID\nSET inventory:before available\nWAIT 1 2000\nCLIENT ID\n")
        assert same_socket and len(same_socket) == 4 and same_socket[1:3] == ["OK", "1"], same_socket
        assert same_socket[0] == same_socket[-1] and same_socket[0].isdigit()
        assert client.ask(replica, "GET", "inventory:before") == ["available"]

        started = monotonic()
        stop(old)
        assert old.poll() is not None
        assert client.ask(primary, "PING") is None, "The fixture's cached address must be unreachable."

        def new_primary():
            selected = client.discover(sentinels, nodes)
            return selected if selected == replica else None

        recovered = eventually(new_primary, deadline=started + 12, label="automatic promotion and rediscovery")
        elapsed = monotonic() - started
        assert recovered != primary, "Do not route new writes to the cached old endpoint."
        assert client.ask(recovered, "GET", "inventory:before") == ["available"]
        assert client.ask(recovered, "SET", "inventory:after", "reserved") == ["OK"]
        assert client.ask(recovered, "GET", "inventory:after") == ["reserved"]
        print(f"PASS: cached address failed; one replica promoted automatically, rediscovered after {elapsed:.2f}s.")
        print("PASS: acknowledged fixture marker retained and a new write succeeded on the promoted node.")


def main():
    if not __debug__:
        raise SystemExit("Run the verifier with Python assertions enabled.")
    if sys.platform != "linux" or os.geteuid() == 0:
        raise SystemExit("Run as an unprivileged Linux user.")
    bin_dir = Path(os.environ.get("TRAINING_REDIS_BIN", ""))
    if not bin_dir.is_absolute():
        raise SystemExit("Set TRAINING_REDIS_BIN to an absolute trusted Redis 8 bin directory.")
    server, cli = (bin_dir / name for name in ("redis-server", "redis-cli"))
    version = subprocess.check_output([str(server), "--version"], text=True, timeout=3)
    if "Redis server v=8." not in version:
        raise SystemExit("This exercise requires Redis 8.")
    with TemporaryDirectory(prefix="training-redis-sentinel-") as scratch:
        exercise(server, cli, Path(scratch))


if __name__ == "__main__":
    main()
