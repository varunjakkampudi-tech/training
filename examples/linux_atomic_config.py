"""Observe path visibility during a controlled, temporary Linux config update."""
import argparse
import json
import os
from pathlib import Path
import selectors
import subprocess
import sys
from tempfile import TemporaryDirectory


OLD = b'{"port": 8080}\n'
NEW = b'{"port": 8081}\n'


def writer(path: Path, in_place: bool) -> None:
    staged = path.with_name(".next.json")
    destination = path if in_place else staged
    with destination.open("wb") as handle:
        handle.write(NEW[:9])
        handle.flush()
        print("paused mid-write", flush=True)
        if sys.stdin.readline() != "continue\n":
            raise RuntimeError("missing parent synchronization")
        handle.write(NEW[9:])
    if not in_place:
        config = json.loads(staged.read_bytes())
        if type(config.get("port")) is not int or not 1 <= config["port"] <= 65535:
            raise ValueError("invalid listener port")
        os.replace(staged, path)


def check(in_place: bool) -> None:
    with TemporaryDirectory(prefix="atomic-config-") as directory:
        path = Path(directory) / "listener.json"
        path.write_bytes(OLD)
        with path.open("rb") as old_handle, subprocess.Popen(
            [sys.executable, __file__, "--child", str(path), *(["--in-place"] if in_place else [])],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        ) as child:
            try:
                with selectors.DefaultSelector() as selector:
                    selector.register(child.stdout, selectors.EVENT_READ)
                    if not selector.select(5) or child.stdout.readline() != b"paused mid-write\n":
                        raise RuntimeError("writer did not reach the synchronization point")
                during = path.read_bytes()
                _, error = child.communicate(b"continue\n", timeout=5)
                if child.returncode:
                    raise RuntimeError(error.decode())
            finally:
                if child.poll() is None:
                    child.kill()
                    child.communicate()
            if during != OLD:
                raise AssertionError(f"reader saw incomplete config: {during!r}")
            if path.read_bytes() != NEW:
                raise AssertionError("new open did not see the full candidate")
            if old_handle.read() != OLD:
                raise AssertionError("old open descriptor did not retain its content")
            print("PASS: during=8080; new open=8081; prior descriptor=8080")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--in-place", action="store_true", help="reproduce the broken write")
    parser.add_argument("--child", type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    if sys.platform != "linux":
        parser.exit(2, "Run this exercise on Linux (including WSL or an existing Linux container).\n")
    if args.child is not None:
        writer(args.child, args.in_place)
    else:
        check(args.in_place)


if __name__ == "__main__":
    main()
