"""Compare independent cache workers using pinned, local, network-disabled Redis."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
import subprocess
import time
import uuid


IMAGE = "redis@sha256:bb186d083732f669da90be8b0f975a37812b15e913465bb14d845db72a4e3e08"
SOCKET = "/tmp/cache.sock"
WORKERS = 6
PUBLISH = ("if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end; "
           "redis.call('SET', KEYS[2], ARGV[2], 'EX', 60); "
           "redis.call('DEL', KEYS[1]); return 1")

WORKER = r"""set -eu
prefix=$1
owner=$2
mode=$3
total=$4
publish=$5
r() { redis-cli -s /tmp/cache.sock --raw -e "$@"; }
value_key="$prefix:cached"
lease_key="$prefix:lease"
wait_at_least() {
  attempt=0
  while [ "$attempt" -lt 120 ]; do
    count=$(r GET "$1")
    if [ "${count:-0}" -ge "$2" ]; then return 0; fi
    attempt=$((attempt + 1))
    sleep 0.05
  done
  echo "Barrier did not open: $1" >&2
  exit 1
}
if [ "$mode" = 'follower-timeout' ]; then
  attempt=0
  while [ "$attempt" -lt 6 ]; do
    [ -n "$(r GET "$lease_key")" ]
    [ -z "$(r GET "$value_key")" ]
    attempt=$((attempt + 1))
    sleep 0.05
  done
  echo TIMEOUT_WITHOUT_ORIGIN
  exit
fi

# Every worker observes the same cold item before either experiment starts.
[ -z "$(r GET "$value_key")" ]
r INCR "$prefix:ready" >/dev/null
wait_at_least "$prefix:ready" "$total"
if [ "$mode" = baseline ]; then
  r INCR "$prefix:origin" >/dev/null
  r SET "$value_key" 'stock=7' EX 60 >/dev/null
  echo 'origin:stock=7'
elif [ "$(r SET "$lease_key" "$owner" NX PX 15000)" = OK ] ; then
  # This teaching barrier ensures all the other workers encounter the lease
  # before the winner can publish. Do not add this barrier to a real request path.
  wait_at_least "$prefix:followers" "$((total - 1))"
  r INCR "$prefix:origin" >/dev/null
  [ "$(r EVAL "$publish" 2 "$lease_key" "$value_key" "$owner" 'stock=7')" -eq 1 ]
  echo 'origin:stock=7'
else
  r INCR "$prefix:followers" >/dev/null
  attempt=0
  while [ "$attempt" -lt 120 ]; do
    value=$(r GET "$value_key")
    if [ -n "$value" ]; then printf 'shared:%s\n' "$value"; exit; fi
    attempt=$((attempt + 1))
    sleep 0.05
  done
  echo "No fill before follower deadline" >&2
  exit 1
fi
"""


def docker(*args, script=None, timeout=30):
    result = subprocess.run(["docker", *args],
                            input=None if script is None else script.encode("utf-8"),
                            capture_output=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(f"Docker check failed ({args[0]}): "
                           + result.stderr.decode("utf-8", errors="replace").strip())
    return result.stdout.decode("utf-8").strip()


def verify_local_engine():
    if os.getenv("DOCKER_HOST") or os.getenv("DOCKER_CONTEXT"):
        raise RuntimeError("Unset endpoint overrides; only a local Docker engine is supported.")
    context = docker("context", "show")
    endpoint = json.loads(docker("context", "inspect", context))[0]["Endpoints"]["docker"]["Host"]
    if not endpoint.startswith(("unix:///", "npipe:////./pipe/")):
        raise RuntimeError("This exercise requires a local socket or named pipe.")
    if docker("info", "--format", "{{.OSType}}") != "linux":
        raise RuntimeError("This pinned Redis image requires a local Linux container engine.")
    docker("image", "inspect", IMAGE, "--format", "{{.Id}}")


def exercise(container):
    def redis(*args):
        return docker("exec", container, "redis-cli", "-s", SOCKET, "--raw", "-e", *args)

    def independent(prefix, index, mode):
        return docker("exec", "-i", container, "sh", "-s", prefix, str(index),
                      mode, str(WORKERS), PUBLISH, script=WORKER)

    with ThreadPoolExecutor(max_workers=WORKERS) as workers:
        for prefix in ("baseline", "shared"):
            pending = [workers.submit(independent, prefix, index, prefix) for index in range(WORKERS)]
            seen = [future.result() for future in pending]
            expected_origin = WORKERS if prefix == "baseline" else 1
            assert seen.count("origin:stock=7") == expected_origin, seen
            assert seen.count("shared:stock=7") == WORKERS - expected_origin, seen
            assert int(redis("GET", f"{prefix}:origin")) == expected_origin
            assert int(redis("GET", f"{prefix}:ready")) == WORKERS
            assert redis("GET", f"{prefix}:cached") == "stock=7"
            assert redis("GET", f"{prefix}:lease") == ""

    # A crashed winner never publishes. The follower's bounded local wait ends
    # without bypassing the lease and creating an unbounded origin stampede.
    lease, value = "failed:lease", "failed:cached"
    started = time.monotonic()
    assert redis("SET", lease, "old-owner", "NX", "PX", "5000") == "OK"
    assert independent("failed", 0, "follower-timeout") == "TIMEOUT_WITHOUT_ORIGIN"
    assert time.monotonic() - started < 5 and redis("GET", lease) == "old-owner"
    assert redis("GET", "failed:origin") == "" and redis("GET", value) == ""
    deadline = time.monotonic() + 7
    while redis("GET", lease):
        if time.monotonic() >= deadline:
            raise AssertionError("Failed owner's lease did not expire.")
        time.sleep(0.10)

    assert redis("SET", lease, "new-owner", "NX", "PX", "15000") == "OK"
    assert redis("EVAL", PUBLISH, "2", lease, value, "old-owner", "stale") == "0"
    assert redis("GET", lease) == "new-owner" and redis("GET", value) == ""
    assert redis("EVAL", PUBLISH, "2", lease, value, "new-owner", "stock=7") == "1"
    assert redis("GET", lease) == "" and redis("GET", value) == "stock=7"
    print("PASS: 6 independent cold workers, 6 origin reads without coordination and 1 with the lease; 5 shared results.")
    print("PASS: bounded follower timeout without fallback stampede; expired owner rejected after replacement; replacement recovered.")


def main():
    verify_local_engine()
    token = uuid.uuid4().hex
    label = "training.redis.concurrency=" + token
    name = "training-redis-concurrency-" + token
    try:
        container = docker(
            "run", "-d", "--name", name, "--label", label, "--pull", "never",
            "--network", "none", "--read-only", "--tmpfs", "/data:size=4m",
            "--tmpfs", "/tmp:size=4m", "--user", "65534:65534",
            "--memory", "48m", "--memory-swap", "48m", "--cpus", "1",
            "--pids-limit", "64", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
            "--entrypoint", "redis-server", IMAGE, "--port", "0", "--unixsocket", SOCKET,
            "--unixsocketperm", "700", "--maxmemory", "8mb", "--save", "", "--appendonly", "no",
        )
        observed = json.loads(docker("inspect", container))[0]
        host = observed["HostConfig"]
        assert host["NetworkMode"] == "none" and not host["PortBindings"]
        assert not any(mount["Type"] in ("volume", "bind") for mount in observed["Mounts"])
        for _ in range(15):
            try:
                if docker("exec", container, "redis-cli", "-s", SOCKET, "PING") == "PONG":
                    break
            except RuntimeError:
                time.sleep(0.15)
        else:
            raise RuntimeError("Redis did not become ready.")
        exercise(container)
    finally:
        owned = docker("ps", "-aq", "--filter", f"label={label}").splitlines()
        if owned:
            assert len(owned) == 1
            docker("rm", "-f", "-v", owned[0])
        assert not docker("ps", "-aq", "--filter", f"label={label}")
        print("Cleanup verified: owned Redis container and temporary storage removed.")


if __name__ == "__main__":
    main()
