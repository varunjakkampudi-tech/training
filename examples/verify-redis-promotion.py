"""Prove an acknowledged Redis write can be absent after manual promotion."""
import os
import subprocess
import sys
import uuid


IMAGE = "redis@sha256:bb186d083732f669da90be8b0f975a37812b15e913465bb14d845db72a4e3e08"
ENGINE = "npipe:////./pipe/docker_engine" if os.name == "nt" else "unix:///var/run/docker.sock"
NAME = "training-redis-replication-" + uuid.uuid4().hex
LABEL = "org.training.fixture=" + NAME

DRILL = r"""set -efu
p() { redis-cli -h 127.0.0.1 -p 6381 --raw -e "$@"; }
r() { redis-cli -h 127.0.0.1 -p 6382 --raw -e "$@"; }

check() {
    if [ "$1" != "$2" ]; then
        printf '%s: wanted <%s>, got <%s>\n' "$3" "$2" "$1" >&2
        exit 1
    fi
}

wait_field() {
    node=$1 field=$2 target=$3 i=0
    while [ "$i" -lt 100 ]; do
        actual=$("$node" INFO replication | tr -d '\r' | sed -n "s/^$field://p")
        if [ "$actual" = "$target" ]; then return 0; fi
        i=$((i+1))
        sleep 0.05
    done
    check "$actual" "$target" "Replication state ($node:$field)"
}

boot() {
    port=$1
    shift
    mkdir "/tmp/redis-$port"
    redis-server --bind 127.0.0.1 --port "$port" --protected-mode yes \
      --daemonize yes --pidfile "/tmp/redis-$port/process.pid" --logfile "/tmp/redis-$port/server.log" \
      --dir "/tmp/redis-$port" --save '' --appendonly no "$@"
}

previous_write() {
    key=$1 value=$2 budget=$3 expected=$4
    result=$(printf 'CLIENT ID\nSET %s %s\nWAIT 1 %s\nCLIENT ID\n' "$key" "$value" "$budget" | p)
    # Responses here must be exactly four whitespace-delimited status/number tokens.
    set -- $result
    check "$#" 4 'Expected connection, SET, WAIT and connection replies'
    case "$1" in ''|*[!0-9]*) printf '%s\n' 'Invalid CLIENT ID' >&2; exit 1;; esac
    check "$4" "$1" 'SET and WAIT must share one connection'
    check "$2" OK 'Primary SET reply'
    check "$3" "$expected" 'Replica acknowledgements'
}
boot 6381 --repl-diskless-sync-delay 0
boot 6382 --replicaof 127.0.0.1 6381
wait_field r master_link_status up
wait_field p connected_slaves 1

# SET and WAIT intentionally share the same client connection.
previous_write replicated present 2000 1
check "$(r GET replicated)" present 'Direct replica observation'
printf '%s\n' 'Healthy link: SET acknowledged, WAIT returned 1, replica has marker.'

# Fault injection: move the still-read-only replica to a local port with no Redis response.
if redis-cli -h 127.0.0.1 -p 6399 -e PING >/dev/null 2>&1; then
    printf '%s\n' 'Unexpected third Redis process' >&2
    exit 1
fi
check "$(r REPLICAOF 127.0.0.1 6399)" OK 'Redirect replica to unavailable local port'
wait_field r master_link_status down
wait_field p connected_slaves 0
check "$(r GET replicated)" present 'Disconnected replica still has earlier marker'

previous_write primary-only accepted 200 0
check "$(p GET primary-only)" accepted 'Old primary really stored the acknowledged write'
check "$(r EXISTS primary-only)" 0 'Replica must not contain primary-only key'
printf '%s\n' 'Disconnected link: SET acknowledged, WAIT returned 0, old primary has marker.'

p SHUTDOWN NOSAVE NOW
if p PING >/dev/null 2>&1; then
    printf '%s\n' 'Old primary must be stopped before promoting' >&2
    exit 1
fi
check "$(r REPLICAOF NO ONE)" OK 'Promote the surviving replica explicitly'
wait_field r role master
check "$(r GET replicated)" present 'New primary retains the replicated value'
check "$(r EXISTS primary-only)" 0 'New primary lacks the old primary-only value'
check "$(r SET recovered writable)" OK 'New primary accepts writes'
check "$(r GET recovered)" writable 'New primary serves new writes'
printf '%s\n' 'PASS: manual promotion retains the replicated marker, loses the primary-only marker, and accepts a new write.'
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
            "--network=none", "--read-only", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,mode=1777",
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
