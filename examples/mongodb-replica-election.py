"""Run a real three-member MongoDB election with no published ports or external data."""
import os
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


def docker(*args, timeout=20, check=True):
    return subprocess.run(["docker", *args], capture_output=True, text=True,
                          encoding="utf-8", errors="replace", timeout=timeout, check=check)


def main():
    if os.getenv("DOCKER_HOST") or os.getenv("DOCKER_CONTEXT"):
        raise SystemExit("Unset Docker endpoint overrides. This lab requires local Docker.")
    endpoint = docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}").stdout.strip()
    local_socket = "unix://" + str(Path.home() / ".docker" / "run" / "docker.sock")
    if not endpoint.startswith("npipe://") and endpoint not in {"unix:///var/run/docker.sock", local_socket}:
        raise SystemExit("Run against a local Docker daemon, not a remote host.")
    if docker("image", "inspect", IMAGE, check=False).returncode:
        raise SystemExit(f"Pull the pinned image before the isolated run: docker pull {IMAGE}")
    name = "training-mongo-election-" + uuid4().hex[:10]
    try:
        result = docker(
            "run", "--rm", "--pull", "never", "--network", "none", "--read-only", "--cap-drop", "ALL",
            "--user", "999:999", "--name", name, "--tmpfs", "/scratch:rw,size=1g,mode=1777",
            "--tmpfs", "/tmp:rw,size=64m,mode=1777", "--env", "HOME=/tmp",
            "--mount", f"type=bind,source={HERE / 'mongodb-replica-election.js'},target=/replica-lab.js,readonly",
            "--entrypoint", "/bin/sh", IMAGE, "-c", BOOT, timeout=150, check=False,
        )
        print(result.stdout, end="")
        if result.returncode or "PASS: 3 members;" not in result.stdout:
            raise SystemExit(result.stderr.strip() or "Replica runner failed")
    finally:
        removed = docker("rm", "-f", name, check=False)
        if removed.returncode and docker("container", "inspect", name, check=False).returncode == 0:
            print(f"Lab cleanup failed; temporary container remains: {name}", file=sys.stderr)


if __name__ == "__main__":
    main()
