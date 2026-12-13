"""Verify Redis transaction errors on a disposable loopback Redis process."""
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from secrets import token_hex
import shutil
import socket
import subprocess
from tempfile import TemporaryDirectory
from time import monotonic, sleep


@dataclass(frozen=True)
class RedisError:
    message: bytes


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def reply(stream):
    prefix = stream.read(1)
    line = stream.readline()
    require(line.endswith(b"\r\n"), "Incomplete Redis reply")
    value = line[:-2]
    if prefix == b"+":
        return value
    if prefix == b"-":
        return RedisError(value)
    if prefix == b":":
        return int(value)
    if prefix in (b"$", b"*"):
        count = int(value)
        if count == -1:
            return None
        require(count >= 0, "Invalid RESP2 reply length")
        if prefix == b"*":
            return [reply(stream) for _ in range(count)]
        data = stream.read(count)
        require(len(data) == count and stream.read(2) == b"\r\n", "Incomplete bulk string")
        return data
    raise RuntimeError(f"Unexpected RESP2 reply: {prefix!r}")


@contextmanager
def connection(port, password):
    with socket.create_connection(("127.0.0.1", port), timeout=2) as client:
        with client.makefile("rb") as stream:
            def command(*parts):
                args = [part.encode("ascii") for part in parts]
                frame = b"*" + str(len(args)).encode() + b"\r\n"
                for arg in args:
                    frame += b"$" + str(len(arg)).encode() + b"\r\n" + arg + b"\r\n"
                client.sendall(frame)
                return reply(stream)
            require(command("AUTH", password) == b"OK", "Fixture authentication failed")
            yield command


def run(port, password):
    with connection(port, password) as first, connection(port, password) as second:
        require(first("SET", "stock", "1") == b"OK", "Could not seed stock")
        require(first("WATCH", "stock") == b"OK", "Could not watch stock")
        require(first("GET", "stock") == b"1", "Could not read stock")
        require(second("DECR", "stock") == 0, "Other client did not reserve the last item")
        require(first("MULTI") == b"OK", "Could not start transaction")
        require(first("DECR", "stock") == b"QUEUED", "Write not queued")
        require(first("EXEC") is None, "Stale reservation should return a null EXEC reply")
        require(first("GET", "stock") == b"0", "Stale reservation changed stock")

        require(first("SET", "label", "not-a-number") == b"OK", "Could not seed label")
        require(first("MULTI") == b"OK", "Could not start mixed batch")
        require(first("SET", "before", "kept") == b"QUEUED", "Initial write not queued")
        require(first("INCR", "label") == b"QUEUED", "Error command not queued")
        require(first("SET", "after", "also-kept") == b"QUEUED", "Final write not queued")
        result = first("EXEC")
        require(isinstance(result, list) and len(result) == 3 and result[0] == b"OK"
                and isinstance(result[1], RedisError) and result[2] == b"OK",
                "EXEC should report one runtime error and two successful writes")
        require(second("MGET", "before", "label", "after") ==
                [b"kept", b"not-a-number", b"also-kept"], "Unexpected effects after EXEC")

        require(first("MULTI") == b"OK", "Could not start invalid-arity batch")
        require(first("SET", "queue-error", "do-not-write") == b"QUEUED", "Write not queued")
        require(isinstance(first("SET", "missing-value"), RedisError), "Malformed command was queued")
        result = first("EXEC")
        require(isinstance(result, RedisError) and result.message.startswith(b"EXECABORT"),
                "A queue-time error should invalidate the batch")
        require(second("EXISTS", "queue-error") == 0, "Discarded batch unexpectedly wrote data")

        script = ("redis.call('SET',KEYS[1],'kept');"
                  "redis.call('INCR',KEYS[2]);"
                  "redis.call('SET',KEYS[3],'not-reached')")
        require(isinstance(first("EVAL", script, "3", "lua-before", "label", "lua-after"),
                           RedisError), "Expected script error")
        require(second("MGET", "lua-before", "label", "lua-after") ==
                [b"kept", b"not-a-number", None], "Earlier script write should survive the error")


def main():
    redis = shutil.which("redis-server")
    require(redis is not None, "redis-server was not found on PATH")
    with socket.socket() as reservation:
        reservation.bind(("127.0.0.1", 0))
        port = reservation.getsockname()[1]
    password = token_hex(32)
    with TemporaryDirectory(prefix="redis-tx-") as directory:
        root = Path(directory)
        config = root / "fixture.conf"
        log = root / "redis.log"
        config.write_text(
            f"bind 127.0.0.1\nport {port}\nprotected-mode yes\nrequirepass {password}\n"
            'save ""\nappendonly no\n', encoding="ascii")
        with log.open("wb") as output, subprocess.Popen(
                [redis, str(config)], cwd=root, stdin=subprocess.DEVNULL,
                stdout=output, stderr=subprocess.STDOUT) as server:
            try:
                deadline = monotonic() + 4
                while True:
                    require(server.poll() is None, "Redis exited before readiness; retry if the port was taken")
                    if b"Ready to accept connections" in log.read_bytes():
                        break
                    require(monotonic() < deadline, "Redis did not become ready")
                    sleep(0.03)
                run(port, password)
            finally:
                if server.poll() is None:
                    server.terminate()
                    try:
                        server.wait(timeout=3)
                    except subprocess.TimeoutExpired:
                        server.kill()
                        server.wait(timeout=3)
    print("PASS: WATCH conflict, runtime command error, queue-time abort, and script error")


if __name__ == "__main__":
    main()
