"""Distinguish expiry, persistence and cache refill in an isolated local Redis fixture."""
import os
import subprocess
import sys
import uuid


IMAGE = "redis@sha256:bb186d083732f669da90be8b0f975a37812b15e913465bb14d845db72a4e3e08"
ENGINE = "npipe:////./pipe/docker_engine" if os.name == "nt" else "unix:///var/run/docker.sock"
NAME = "training-redis-expiry-" + uuid.uuid4().hex
LABEL = "org.training.fixture=" + NAME

DRILL = r"""
set -efu
redis() { redis-cli --raw -e -s /tmp/redis.sock "$@"; }
check() {
  if [ "$1" != "$2" ]; then
    printf '%s: expected <%s>, got <%s>\n' "$3" "$2" "$1" >&2
    exit 1
  fi
}
redis-server --port 0 --unixsocket /tmp/redis.sock --unixsocketperm 700 \
  --daemonize yes --pidfile /tmp/redis.pid --logfile /tmp/redis.log \
  --dir /tmp --save '' --appendonly no
until_ready=0
until redis PING >/dev/null 2>&1; do
  until_ready=$((until_ready+1)); test "$until_ready" -lt 40
  sleep 0.05
done

product_us=catalog:demo-42:USD
product_in=catalog:demo-42:INR
check "$(redis PTTL "$product_us")" -2 'Cold miss'
check "$(redis SET catalog:version v1)" OK 'Set persistent sentinel'
check "$(redis PTTL catalog:version)" -1 'Persistent key is not a miss'
check "$(redis SET revision:keep old PX 60000)" OK 'Timed prior value'
keep_before=$(redis PEXPIRETIME revision:keep)
test "$keep_before" -gt 0
check "$(redis SET revision:keep updated KEEPTTL)" OK 'Preserving update'
check "$(redis GET revision:keep)" updated 'Preserving update writes its data'
check "$(redis PEXPIRETIME revision:keep)" "$keep_before" 'KEEPTTL preserves the original absolute deadline'
check "$(redis SET revision:keep next)" OK 'Ordinary update'
check "$(redis PTTL revision:keep)" -1 'Plain SET removed the deadline'

check "$(redis SET "$product_in" INR:700 PX 60000)" OK 'Independent scope'
check "$(redis SET "$product_us" USD:10 PX 1800)" OK 'Timed scoped cache entry'
ttl=$(redis PTTL "$product_us")
test "$ttl" -ge 0 -a "$ttl" -le 1800
origin=USD:12
check "$(redis GET "$product_us")" USD:10 'Before expiry the cached version can be stale'
poll=0
until [ "$(redis PTTL "$product_us")" = -2 ]; do
  poll=$((poll+1)); test "$poll" -lt 100
  sleep 0.05
done
check "$(redis GET "$product_us")" '' 'Expired scope is now a miss'
check "$(redis GET "$product_in")" INR:700 'Other scope unaffected'
check "$(redis GET catalog:version)" v1 'Persistent key unaffected'
check "$(redis SET "$product_us" "$origin" PX 60000)" OK 'Refill the missed scope from current origin'
check "$(redis GET "$product_us")" USD:12 'Refill no longer serves stale value'
expired=$(redis INFO stats | tr -d '\r' | sed -n 's/^expired_keys://p')
evicted=$(redis INFO stats | tr -d '\r' | sed -n 's/^evicted_keys://p')
test "$expired" -ge 1
check "$evicted" 0 'No memory eviction here'
printf '%s\n' 'PASS: missing/persistent/timed states, KEEPTTL vs plain SET, scoped expiration miss and origin refill (no eviction).'
"""


def command(*args, script=None, timeout=15):
    result = subprocess.run(
        ["docker", "--host", ENGINE, *args], input=None if script is None else script.encode("utf-8"), capture_output=True, timeout=timeout, check=False,
    )
    output = result.stdout.decode("utf-8", "replace").strip()
    if result.returncode != 0:
        raise RuntimeError(f"Docker fixture {args[0]} failed: {output}\n"
                           + result.stderr.decode("utf-8", "replace").strip())
    return output


def owned():
    return command("container", "ls", "--all", "--no-trunc",
                   "--filter", "label=" + LABEL, "--format", "{{.ID}}").splitlines()


def cleanup():
    ids = owned()
    if not ids:
        return
    if len(ids) != 1 or len(ids[0]) != 64 or any(c not in "0123456789abcdef" for c in ids[0]):
        raise RuntimeError("Unexpected owned fixture identity")
    current = ids[0]
    template = '{{.Id}}|{{.Name}}|{{.Config.Image}}|{{index .Config.Labels "org.training.fixture"}}'
    if command("inspect", "--format", template, current) != f"{current}|/{NAME}|{IMAGE}|{NAME}":
        raise RuntimeError("Refusing cleanup without exact fixture identity")
    command("rm", "--force", current)
    if owned():
        raise RuntimeError("Fixture removal not verified")


def main():
    try:
        result = command(
            "run", "--pull=never", "--rm", "--interactive", "--name", NAME, "--label", LABEL,
            "--network=none", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,mode=1777", "--tmpfs", "/data:rw,noexec,nosuid,nodev,mode=1777",
            "--workdir", "/tmp", "--user", "65534:65534", "--memory", "128m", "--pids-limit", "100",
            "--entrypoint", "sh", IMAGE, "-s", script=DRILL, timeout=55,
        )
        print(result)
    finally:
        prior_error = sys.exc_info()[1]
        try:
            cleanup()
        except (RuntimeError, OSError, subprocess.SubprocessError) as failure:
            if prior_error is None:
                raise
            print(f"Fixture cleanup also failed: {failure}", file=sys.stderr)


if __name__ == "__main__":
    main()
