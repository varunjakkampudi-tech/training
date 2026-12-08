"""Run a real three-member MongoDB election with no published ports or external data."""
import os
import re
from pathlib import Path
import subprocess
import sys
from uuid import uuid4

IMAGE = "mongo@sha256:6f55a078e025aa29fea2826c82f67ff2f774b82efd816c4c30bbfe67904f0bb8"


HERE = Path(__file__).resolve().parent
BOOT = """
set -eu
for port in 27017 27018 27019; do
  mkdir "/scratch/node-$port"
  mongod --replSet training --port "$port" --bind_ip 127.0.0.1 --nounixsocket \\
    --dbpath "/scratch/node-$port" --logpath "/scratch/node-$port.log" --fork \\
    --wiredTigerCacheSizeGB 0.25 --setParameter diagnosticDataCollectionEnabled=false
done
exec mongosh --nodb --quiet --file /replica-lab.js
"""


def docker(*args, endpoint=None, timeout=20, check=True):
    host_args = ("--host", endpoint) if endpoint is not None else ()
    return subprocess.run(["docker", *host_args, *args], capture_output=True, text=True,
                          encoding="utf-8", errors="replace", timeout=timeout, check=check)


def local_endpoint(endpoint, home):
    local_socket = "unix://" + str(home / ".docker" / "run" / "docker.sock")
    return (endpoint in {"unix:///var/run/docker.sock", local_socket}
            or re.fullmatch(r"npipe:////\./pipe/[A-Za-z0-9_-]{1,128}", endpoint) is not None)


def main():
    if os.getenv("DOCKER_HOST") or os.getenv("DOCKER_CONTEXT"):
        raise SystemExit("Unset Docker endpoint overrides. This lab requires local Docker.")
    endpoint = docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}").stdout.strip()
    if not local_endpoint(endpoint, Path.home()):
        raise SystemExit("Run against a local Docker daemon, not a remote host.")
    if docker("image", "inspect", IMAGE, endpoint=endpoint, check=False).returncode:
        raise SystemExit(f"Pull the pinned image before the isolated run: docker pull {IMAGE}")
    name = "training-mongo-election-" + uuid4().hex[:10]
    try:
        result = docker(
            "run", "--rm", "--pull", "never", "--network", "none", "--read-only", "--cap-drop", "ALL",
            "--user", "999:999", "--name", name, "--tmpfs", "/scratch:rw,size=1g,mode=1777",
            "--tmpfs", "/tmp:rw,size=64m,mode=1777", "--env", "HOME=/tmp",
            "--mount", f"type=bind,source={HERE / 'mongodb-replica-election.js'},target=/replica-lab.js,readonly",
            "--entrypoint", "/bin/sh", IMAGE, "-c", BOOT, endpoint=endpoint, timeout=150, check=False,
        )
        print(result.stdout, end="")
        if result.returncode or "PASS: 3 members;" not in result.stdout:
            raise SystemExit(result.stderr.strip() or "Replica runner failed")
    finally:
        removed = docker("rm", "-f", name, endpoint=endpoint, check=False)
        if removed.returncode and docker("container", "inspect", name, endpoint=endpoint, check=False).returncode == 0:
            print(f"Lab cleanup failed; temporary container remains: {name}", file=sys.stderr)


if __name__ == "__main__":
    main()
