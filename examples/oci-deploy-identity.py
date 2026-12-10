"""Rehearse distinct OCI builder and deployer identities on one disposable Linux Docker host."""
import base64
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import tempfile
import time
from contextlib import ExitStack

import bcrypt

REGISTRY = "ghcr.io/project-zot/zot:v2.1.24@sha256:d8e106547699efc16c0267d7ff29efd7b17d93ecfc8c3b4d76437c2a690d9030"
BASE = "docker.io/library/node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5"
ACCEPT = ", ".join((
    "application/vnd.oci.image.manifest.v1+json",
    "application/vnd.docker.distribution.manifest.v2+json",
))


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def docker(*args, config=None, host=None, check=True):
    env = os.environ.copy()
    command = ["docker"]
    if config is not None:
        require(host is not None, "Isolated role needs an explicit local Docker endpoint")
        for key in ("DOCKER_CONFIG", "DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_AUTH_CONFIG"):
            env.pop(key, None)
        command.extend(("--host", host, "--config", str(config)))
    result = subprocess.run(
        [*command, *args], text=True, capture_output=True, env=env, timeout=100,
    )
    if check and result.returncode:
        raise RuntimeError(f"Docker {args[0]} failed: {result.stderr.strip()}")
    return result


def write_json(path, value):
    Path(path).write_text(json.dumps(value, indent=2), encoding="utf-8")


def basic(user, password):
    return base64.b64encode(f"{user}:{password}".encode()).decode("ascii")


def registry_request(port, method, path, authorization=None):
    # No redirects, proxy, remote host, or system credential store.
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
    try:
        headers = {"Accept": ACCEPT}
        if authorization:
            headers["Authorization"] = f"Basic {authorization}"
        conn.request(method, path, headers=headers)
        response = conn.getresponse()
        payload = response.read(512 * 1024 + 1)
        require(len(payload) <= 512 * 1024, "Unexpectedly large registry response")
        return response.status, response.getheader("Docker-Content-Digest"), payload
    finally:
        conn.close()


def manifest(port, repository, reference, authorization):
    status, header, contents = registry_request(port, "GET", f"/v2/{repository}/manifests/{reference}", authorization)
    require(status == 200, f"Expected an authorized manifest read, got HTTP {status}")
    digest = "sha256:" + hashlib.sha256(contents).hexdigest()
    require(re.fullmatch(r"sha256:[0-9a-f]{64}", digest) and header == digest,
            "Registry manifest bytes and recorded digest disagree")
    require(json.loads(contents).get("schemaVersion") == 2, "Unexpected manifest schema")
    if reference.startswith("sha256:"):
        require(reference == digest, "Manifest is not the approved immutable digest")
    return digest


def wait_ready(port, registry):
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        try:
            if registry_request(port, "GET", "/readyz")[0] == 200:
                return
        except OSError:
            pass  # Linux Docker proxy can bind before the registry is serving.
        time.sleep(0.2)
    logs = docker("logs", "--tail", "8", registry, check=False)
    raise RuntimeError(f"Disposable registry did not start: {logs.stdout}{logs.stderr}")


def remove_image(reference):
    if docker("image", "inspect", reference, check=False).returncode == 0:
        docker("image", "rm", reference)


def stage_fixture(source, marker, reference, role):
    work = source / marker
    work.mkdir()
    (work / "app.cjs").write_text(
        f"console.log(JSON.stringify({{release: '{marker}', uid: process.getuid()}}));\n",
        encoding="utf-8",
    )
    (work / "Dockerfile").write_text(
        f"FROM {BASE}\nCOPY app.cjs /app.cjs\nUSER 65532:65532\nENTRYPOINT [\"node\", \"/app.cjs\"]\n",
        encoding="utf-8",
    )
    docker("build", "--pull=false", "--network=none", "--tag", reference, str(work), **role)
    docker("push", reference, **role)


def run():
    host = docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}").stdout.strip()
    require(host.startswith(("npipe://", "unix://")), "Use a local Linux container engine, not a remote Docker context")
    require(os.environ.get("DOCKER_HOST", host) == host,
            "Unset a Docker host override that differs from the selected local context")
    require(docker("info", "--format", "{{.OSType}}").stdout.strip() == "linux", "Linux containers required")
    docker("image", "inspect", REGISTRY)
    docker("image", "inspect", BASE)
    name = f"training-oci-{secrets.token_hex(8)}"
    registry = f"{name}-registry"
    target = f"{name}-target"
    network = f"{name}-network"
    repository = f"training/{name}"
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    endpoint = f"127.0.0.1:{port}"
    moving_tag = f"{endpoint}/{repository}:candidate"

    with tempfile.TemporaryDirectory(prefix=name) as temp, ExitStack() as cleanup:
        work = Path(temp)
        auth = {}
        role = {}
        password_lines = []
        for identity in ("builder", "deployer"):
            password = secrets.token_urlsafe(24)
            auth[identity] = basic(identity, password)
            password_lines.append(identity.encode() + b":" + bcrypt.hashpw(password.encode(), bcrypt.gensalt()))
            config = work / identity
            config.mkdir()
            write_json(config / "config.json", {"auths": {endpoint: {"auth": auth[identity]}}})
            role[identity] = {"config": config, "host": host}
        policy = work / "registry"
        policy.mkdir()
        (policy / "htpasswd").write_bytes(b"\n".join(password_lines) + b"\n")
        write_json(policy / "config.json", {
            "distSpecVersion": "1.1.1",
            "storage": {"rootDirectory": "/var/lib/registry"},
            "http": {
                "address": "0.0.0.0", "port": "5000", "compat": ["docker2s2"],
                "auth": {"htpasswd": {"path": "/etc/zot/htpasswd"}},
                "accessControl": {"repositories": {repository: {"policies": [
                    {"users": ["builder"], "actions": ["read", "create", "update"]},
                    {"users": ["deployer"], "actions": ["read"]},
                ]}}},
            },
        })
        docker("network", "create", "--driver", "bridge", network)
        cleanup.callback(docker, "network", "rm", network)
        docker(
            "create", "--name", registry, "--pull", "never", "--network", network,
            "--publish", f"{endpoint}:5000", "--memory", "256m", "--cpus", "1",
            "--mount", f"type=bind,source={policy / 'config.json'},target=/etc/zot/config.json,readonly",
            "--mount", f"type=bind,source={policy / 'htpasswd'},target=/etc/zot/htpasswd,readonly",
            REGISTRY,
        )
        cleanup.callback(docker, "rm", "-fv", registry)
        docker("start", registry)
        require(docker("port", registry, "5000/tcp").stdout.strip() == endpoint,
                "Registry must expose only the selected loopback mapping")
        wait_ready(port, registry)

        cleanup.callback(remove_image, moving_tag)
        stage_fixture(work, "approved", moving_tag, role["builder"])
        approved = manifest(port, repository, "candidate", auth["builder"])
        status = registry_request(port, "GET", f"/v2/{repository}/manifests/{approved}")[0]
        require(status in (401, 403), f"Anonymous manifest read must be denied, got {status}")
        status = registry_request(port, "POST", f"/v2/{repository}/blobs/uploads/", auth["deployer"])[0]
        require(status in (401, 403), f"Read-only deployer must not start upload, got {status}")
        print("Registry policy: builder published; anonymous read and deployer upload were denied.")

        stage_fixture(work, "later", moving_tag, role["builder"])
        later = manifest(port, repository, "candidate", auth["deployer"])
        require(later != approved, "The candidate tag must move to different bytes")
        require(manifest(port, repository, approved, auth["deployer"]) == approved,
                "The deployer must read the previously approved digest")
        # The deployment decision holds the prior digest, not a mutable tag.
        immutable = f"{endpoint}/{repository}@{approved}"
        local_image = docker("image", "inspect", immutable, check=False)
        remove_image(moving_tag)
        if local_image.returncode == 0:
            remove_image(immutable)
        require(docker("image", "inspect", immutable, check=False).returncode != 0,
                "Approved reference was still present before the deployer pull")
        cleanup.callback(remove_image, immutable)
        docker("pull", immutable, **role["deployer"])
        # Register cleanup before start; a timeout must not leave a runnable target.
        cleanup.callback(docker, "rm", "-f", target, check=False)
        result = docker(
            "run", "--rm", "--name", target, "--pull", "never", "--network", "none",
            "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
            "--memory", "96m", "--cpus", "1", "--pids-limit", "32", immutable,
        )
        require(json.loads(result.stdout) == {"release": "approved", "uid": 65532},
                "The isolated target did not run the expected approved release as non-root")
        print("Deployment: read-only identity pulled the approved digest and ran it as non-root despite the tag move.")
    print("Temporary role configs, lab registry, target, network, and local release references removed.")


if __name__ == "__main__":
    run()
