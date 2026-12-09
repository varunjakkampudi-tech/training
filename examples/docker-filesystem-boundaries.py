"""Verify Docker image, writable layer, bind mount and volume boundaries."""

import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from uuid import uuid4


IMAGE = "node@sha256:ebfe2f90462722a7a4de65e91990e97fe0d401c70e0e762c5b53302f905ec1c1"
LABEL = "io.techlearning.filesystem-lab"


def docker(*args, ok=True):
    result = subprocess.run(
        ["docker", *args], capture_output=True, text=True, encoding="utf-8", timeout=45,
    )
    if ok and result.returncode:
        raise RuntimeError(f"Docker {args[0]} failed: {result.stderr.strip()}")
    return result


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    require(not any(os.getenv(key) for key in ("DOCKER_HOST", "DOCKER_CONTEXT")),
            "Select a local engine without DOCKER_HOST or DOCKER_CONTEXT overrides")
    context = docker("context", "show").stdout.strip()
    endpoint = json.loads(docker("context", "inspect", context).stdout)[0]["Endpoints"]["docker"]["Host"]
    require(endpoint.startswith(("unix:///", "npipe:////./pipe/")), "Use a local Docker socket")
    require(docker("info", "--format", "{{.OSType}}").stdout.strip() == "linux",
            "Use a Linux container engine")
    inspected = json.loads(docker("image", "inspect", IMAGE).stdout)[0]
    image_id = inspected["Id"]
    require(not inspected["Config"].get("Volumes"), "Fixture image must not declare volumes")

    token = uuid4().hex
    name = f"training-fs-{token}"
    selector = f"{LABEL}={token}"
    containers = []
    volume_created = False

    def container(host, suffix, script):
        created = docker(
            "create", "--pull", "never", "--name", f"{name}-{suffix}", "--label", selector,
            "--network", "none", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
            "--pids-limit", "24", "--memory", "48m", "--memory-swap", "48m", "--cpus", "0.5",
            "--mount", f"type=bind,src={host},dst=/host,readonly",
            "--mount", f"type=volume,src={name},dst=/persist,volume-nocopy",
            "--entrypoint", "/bin/sh", IMAGE, "-ec", script,
        ).stdout.strip()
        containers.append(created)
        obj = json.loads(docker("container", "inspect", created).stdout)[0]
        require(obj["Image"] == image_id and obj["Config"]["Labels"].get(LABEL) == token,
                "Container is not from the expected image or fixture")
        require({(mount["Type"], mount["Destination"], mount["RW"]) for mount in obj["Mounts"]}
                == {("bind", "/host", False), ("volume", "/persist", True)}, "Unexpected mount topology")
        return created

    def observe(cid, fields):
        actual = docker("start", "--attach", cid).stdout.strip()
        require(actual == fields, f"Unexpected filesystem observation: {actual!r}")

    with TemporaryDirectory(prefix="training-fs-") as folder:
        host = Path(folder, "bind")
        host.mkdir()
        require("," not in str(host), "Docker --mount source must not contain a comma")
        sentinel = host / "source"
        sentinel.write_bytes(b"host-one")
        require(docker("volume", "inspect", name, ok=False).returncode != 0,
                "Unexpected volume name collision")
        try:
            docker("volume", "create", "--driver", "local", "--label", selector, name)
            volume_created = True
            probe = (
                'if test -f /training-layer; then layer=$(cat /training-layer); else layer=absent; fi; '
                'if test -f /persist/item; then durable=$(cat /persist/item); else durable=absent; fi; '
                'host=$(cat /host/source); '
                'if (printf tampered > /host/source) 2>/dev/null; then exit 23; fi; '
                'printf "%s|%s|%s\\n" "$layer" "$durable" "$host"; '
            )
            writer = container(host, "first",
                               probe + "printf layer-data > /training-layer; printf volume-data > /persist/item")
            observe(writer, "absent|absent|host-one")
            require(sentinel.read_bytes() == b"host-one", "Container changed the host file")
            sentinel.write_bytes(b"host-two")
            observe(writer, "layer-data|volume-data|host-two")
            docker("container", "rm", writer)
            containers.remove(writer)
            replacement = container(host, "replacement", probe)
            observe(replacement, "absent|volume-data|host-two")
            require(sentinel.read_bytes() == b"host-two", "Container changed the host file")
            require(json.loads(docker("image", "inspect", IMAGE).stdout)[0]["Id"] == image_id,
                    "Image identity unexpectedly changed")
        finally:
            for cid in reversed(containers):
                docker("container", "rm", "--force", cid)
            if volume_created:
                obj = json.loads(docker("volume", "inspect", name).stdout)[0]
                require(obj["Labels"].get(LABEL) == token, "Refusing removal of an unowned volume")
                docker("volume", "rm", name)
    print("Same container kept its layer; replacement kept only volume data; host changes were visible read-only.")


if __name__ == "__main__":
    main()
