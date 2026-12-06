"""Cache-aside exercise. Uses only synthetic data and Docker's local Linux engine."""
import json
import os
import subprocess
import time
import uuid

IMAGE = "redis@sha256:bb186d083732f669da90be8b0f975a37812b15e913465bb14d845db72a4e3e08"


def docker(*args, input_text=None):
    return subprocess.run(["docker", *args], input=input_text, capture_output=True,
                          text=True, encoding="utf-8", timeout=20)


def checked(*args, input_text=None):
    result = docker(*args, input_text=input_text)
    result.check_returncode()
    return result.stdout.strip()


def verify(condition, explanation):
    if not condition:
        raise RuntimeError(explanation)


def main():
    # Never run this against an externally selected endpoint.
    verify(not any(os.getenv(key) for key in ("DOCKER_HOST", "DOCKER_CONTEXT")),
           "Unset DOCKER_HOST and DOCKER_CONTEXT; use a local engine")
    context = checked("context", "show")
    endpoint = json.loads(checked("context", "inspect", context))[0]["Endpoints"]["docker"]["Host"]
    verify(endpoint.startswith(("unix:///", "npipe:////./pipe/")), "Use a local Docker socket")
    verify(checked("info", "--format", "{{.OSType}}") == "linux", "Use a Linux engine")
    token = uuid.uuid4().hex
    name = f"training-redis-cache-{token}"
    label = f"training.redis.exercise={token}"
    source = {"product:demo-42": "stock=7"}
    origin_reads = 0
    counters = dict(hit=0, miss=0, unavailable=0, refill_failure=0)

    def redis(*args, input_text=None, require_success=True):
        mode = ("-i",) if input_text is not None else ()
        result = docker("exec", *mode, name, "redis-cli", "-s", "/tmp/cache.sock",
                        "--raw", "-e", *args, input_text=input_text)
        if require_success:
            result.check_returncode()
        return result.stdout.strip()

    def read(key):
        nonlocal origin_reads
        try:
            cached = redis("GET", key)
        except subprocess.CalledProcessError as exc:
            verify("Could not connect to Redis" in exc.stderr, "Not a Redis transport failure")
            counters["unavailable"] += 1
            cached = None
        if cached:
            counters["hit"] += 1
            return cached, "cache"
        if cached == "":
            counters["miss"] += 1
        origin_reads += 1
        value = source[key]
        if cached is not None:
            try:
                verify(redis("SET", key, value, "EX", "600") == "OK", "Refill not acknowledged")
            except subprocess.CalledProcessError:
                counters["refill_failure"] += 1
        return value, "origin"

    try:
        checked("run", "-d", "--name", name, "--label", label, "--pull", "never",
                "--network", "none", "--read-only", "--tmpfs", "/data",
                "--tmpfs", "/tmp", "--user", "65534:65534",
                "--memory", "32m", "--memory-swap", "32m", "--cpus", "0.5",
                "--pids-limit", "32", "--cap-drop", "ALL", "--security-opt",
                "no-new-privileges", "--entrypoint", "sh", IMAGE, "-c",
                "redis-server --port 0 --unixsocket /tmp/cache.sock --unixsocketperm 700 "
                "--maxmemory 2mb --maxmemory-policy allkeys-lru --save '' --appendonly no & "
                "wait $!; exec sleep 180")
        topology = json.loads(checked("inspect", name))[0]
        verify(topology["HostConfig"]["NetworkMode"] == "none"
               and not topology["HostConfig"]["PortBindings"]
               and not any(mount["Type"] == "volume" for mount in topology["Mounts"]),
               "Expected no network, published ports or persistent mounts")
        for _ in range(20):
            if redis("PING", require_success=False) == "PONG":
                break
            time.sleep(0.2)
        else:
            raise RuntimeError("Redis did not become ready")
        key, expected = next(iter(source.items()))
        verify(read(key) == (expected, "origin") and read(key) == (expected, "cache"),
               "Cold miss or subsequent hit was incorrect")
        # At most 128 x 64 KiB incoming bytes, serial (8 MiB total), never production traffic.
        for index in range(128):
            verify(redis("-x", "SET", f"filler:{index}", input_text="x" * 65536) == "OK",
                   "Bounded pressure write did not succeed")
            if redis("EXISTS", key) == "0":
                break
        else:
            raise RuntimeError("Target key did not evict within pressure budget")
        stats = dict(line.split(":", 1) for line in redis("INFO", "stats").splitlines()
                     if ":" in line)
        verify(int(stats["evicted_keys"]) > 0 and int(stats["expired_keys"]) == 0,
               "Expected memory eviction, not expiry")
        verify(read(key) == (expected, "origin") and read(key) == (expected, "cache"),
               "Eviction fallback/refill was incorrect")
        redis("SHUTDOWN", "NOSAVE")
        verify(read(key) == (expected, "origin"), "Stopped Redis broke origin read")
        verify(counters == dict(hit=2, miss=2, unavailable=1, refill_failure=0)
               and origin_reads == 3, "Unexpected cache or origin counters")
        print(f"PASS: writes={index + 1}, evictions={stats['evicted_keys']}, "
              f"expired={stats['expired_keys']}, origin_reads={origin_reads}, {counters}")
    finally:
        owned = checked("ps", "-aq", "--filter", f"label={label}").splitlines()
        if owned:
            verify(len(owned) == 1, "Unexpected number of owned containers")
            checked("rm", "-f", "-v", owned[0])
        verify(not checked("ps", "-aq", "--filter", f"label={label}"),
               "Fixture container remains")
        print("Cleanup verified: no fixture container; no volumes or host ports created")


if __name__ == "__main__":
    main()
