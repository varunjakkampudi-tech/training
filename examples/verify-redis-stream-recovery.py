"""Disposable Redis 8 + SQLite exercise: recover a pending event safely."""

import json
import os
from pathlib import Path
import shutil
import socket
import sqlite3
import subprocess
from tempfile import TemporaryDirectory
from time import monotonic, sleep


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def apply_once(db, event_key, units):
    # The dedupe marker and effect commit or roll back together.
    with db:
        inserted = db.execute(
            "INSERT INTO receipts VALUES (?) ON CONFLICT DO NOTHING", (event_key,)
        ).rowcount
        if inserted:
            db.execute("UPDATE tally SET units = units + ?", (units,))
    return bool(inserted)


def exercise(command, db):
    stream, group = "warehouse", "inventory"
    event = command("XADD", stream, "*", "event", "stock-adjust:42", "units", "3")
    command("XGROUP", "CREATE", stream, group, "0")
    original = command("XREADGROUP", "GROUP", group, "worker-a", "STREAMS", stream, ">")
    require(original == [[stream, [[event, ["event", "stock-adjust:42", "units", "3"]]]]], original)
    require(apply_once(db, "stock-adjust:42", 3), "first receipt did not commit")
    # Worker A stops after the commit, before XACK.
    require(command("XPENDING", stream, group, "-", "+", "1")[0][:2] == [event, "worker-a"],
            "expected a pending entry owned by worker-a")
    require(command("XREADGROUP", "GROUP", group, "worker-b", "STREAMS", stream, ">") is None,
            "new-only reads must not recover a pending entry")
    require(command("XAUTOCLAIM", stream, group, "worker-b", "3600000", "0-0", "COUNT", "10")[1] == [],
            "fresh entries must not be stolen")
    # Zero wait is deliberate for deterministic replay, not an operational recommendation.
    _, claimed, deleted = command("XAUTOCLAIM", stream, group, "worker-b", "0", "0-0", "COUNT", "10")
    require(claimed == original[0][1] and deleted == [], "claim did not recover the original payload")
    pending = command("XPENDING", stream, group, "-", "+", "1")
    require(pending[0][:2] == [event, "worker-b"] and pending[0][3] == 2, pending)
    # Read fields from the actual reclaimed record.
    fields = dict(zip(claimed[0][1][::2], claimed[0][1][1::2]))
    require(not apply_once(db, fields["event"], int(fields["units"])), "duplicate effect")
    require(db.execute("SELECT units FROM tally").fetchone() == (3,), "expected one stock adjustment")
    require(command("XACK", stream, group, event) == 1, "pending record not acknowledged")
    require(command("XACK", stream, group, event) == 0, "duplicate ack changed pending state")
    require(command("XPENDING", stream, group)[0] == 0, "pending list is not clear")
    require(command("XLEN", stream) == 1, "ack unexpectedly deleted stream history")


def main():
    bin_dir = os.environ.get("TRAINING_REDIS_BIN")
    server, cli = (
        str(Path(bin_dir) / (name + (".exe" if os.name == "nt" else ""))) if bin_dir
        else shutil.which(name) for name in ("redis-server", "redis-cli")
    )
    if not server or not cli:
        raise SystemExit("Provide Redis 8 tools on PATH or set TRAINING_REDIS_BIN to their directory.")
    env = {k: v for k, v in os.environ.items() if not k.startswith("REDISCLI_")}
    with TemporaryDirectory(prefix="redis-stream-training-") as temp:
        with socket.socket() as reservation:
            reservation.bind(("127.0.0.1", 0))
            port = reservation.getsockname()[1]
        base = [cli, "-2", "--json", "-e", "-h", "127.0.0.1", "-p", str(port)]

        def call(*args):
            return subprocess.run(base + list(args), env=env, capture_output=True,
                                  text=True, timeout=2, check=True).stdout

        def command(*args):
            return json.loads(call(*args))

        with (Path(temp) / "redis.log").open("w", encoding="utf-8") as log:
            child = subprocess.Popen([server, "--bind", "127.0.0.1", "--port", str(port),
                                      "--protected-mode", "yes", "--save", "", "--appendonly", "no"],
                                     cwd=temp, stdout=log, stderr=subprocess.STDOUT)
            try:
                deadline = monotonic() + 5
                while monotonic() < deadline and child.poll() is None:
                    try:
                        info = call("INFO", "server")
                    except (subprocess.SubprocessError, ValueError):
                        sleep(0.04)
                        continue
                    if f"process_id:{child.pid}" in info.splitlines():
                        break
                    sleep(0.04)
                else:
                    raise RuntimeError("Could not verify ownership of the isolated Redis process.")
                db = sqlite3.connect(Path(temp) / "effects.sqlite")
                try:
                    db.executescript("CREATE TABLE receipts(event_key TEXT PRIMARY KEY);"
                                     "CREATE TABLE tally(units INTEGER NOT NULL); INSERT INTO tally VALUES (0);")
                    exercise(command, db)
                finally:
                    db.close()
            finally:
                if child.poll() is None:
                    child.terminate()
                    try:
                        child.wait(timeout=3)
                    except subprocess.TimeoutExpired:
                        child.kill()
                        child.wait(timeout=3)
    print("PASS: pending ownership transferred; one committed effect, zero pending, one stream entry.")


if __name__ == "__main__":
    main()
