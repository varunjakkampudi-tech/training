"""Back up and restore quiesced synthetic files with disposable Docker volumes."""

import json
import os
import subprocess
import time
import uuid


IMAGE = "node@sha256:ebfe2f90462722a7a4de65e91990e97fe0d401c70e0e762c5b53302f905ec1c1"
LABEL = "io.techlearning.volume-restore"


def docker(*args, ok=True):
    call = subprocess.run(
        ["docker", *args], capture_output=True, text=True, encoding="utf-8", timeout=45,
    )
    if ok and call.returncode:
        raise RuntimeError(f"Docker {args[0]} failed: {call.stderr.strip()}")
    return call


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def mount(volume, destination, *, writable=False):
    readonly = "" if writable else ",readonly"
    return ("--mount", f"type=volume,src={volume},dst={destination},volume-nocopy{readonly}")


def main():
    require(not any(os.getenv(key) for key in ("DOCKER_HOST", "DOCKER_CONTEXT")),
            "Unset DOCKER_HOST and DOCKER_CONTEXT and select a local engine")
    context = docker("context", "show").stdout.strip()
    endpoint = json.loads(docker("context", "inspect", context).stdout)[0]["Endpoints"]["docker"]["Host"]
    require(endpoint.startswith(("unix:///", "npipe:////./pipe/")), "Use a local Docker socket")
    require(docker("info", "--format", "{{.OSType}}").stdout.strip() == "linux",
            "Use a Linux container engine")
    docker("image", "inspect", IMAGE)

    token = uuid.uuid4().hex
    selector = f"{LABEL}={token}"
    names = [f"training-volume-restore-{token}-{part}" for part in ("source", "archive", "target", "reject")]
    source, archive, target, reject = names

    def run(script, *mounts, ok=True):
        return docker(
            "run", "--rm", "--pull", "never", "--label", selector,
            "--network", "none", "--read-only", "--cap-drop", "ALL",
            "--security-opt", "no-new-privileges", "--memory", "48m",
            "--memory-swap", "48m", "--cpus", "0.5", "--pids-limit", "24",
            *mounts, "--entrypoint", "/bin/sh", IMAGE, "-ec", script, ok=ok,
        )

    def inspect_volume(name):
        result = docker("volume", "inspect", name, ok=False)
        return json.loads(result.stdout)[0] if result.returncode == 0 else None

    def owned(volume):
        return (volume and volume["Driver"] == "local" and not volume["Options"]
                and volume["Labels"].get(LABEL) == token)

    for name in names:
        require(inspect_volume(name) is None, "Unexpected volume name collision")

    try:
        for name in names:
            docker("volume", "create", "--driver", "local", "--label", selector, name)
            require(owned(inspect_volume(name)), "Volume ownership or topology mismatch")

        seed = "mkdir -p /data/nested; printf 'inventory:v1\n' >/data/ticket; printf 'draft\n' >/data/nested/state"
        run(seed, *mount(source, "/data", writable=True))
        list_files = "cd /data; find . -type f | sort; sha256sum ./nested/state ./ticket"
        before = run(list_files, *mount(source, "/data")).stdout
        require(before.splitlines()[:2] == ["./nested/state", "./ticket"], "Unexpected fixture contents")

        run("cd /artifacts; tar -cf snapshot.tar -C /data .; sha256sum snapshot.tar > snapshot.sha256",
            *mount(source, "/data"), *mount(archive, "/artifacts", writable=True))

        # The last good snapshot is now deliberately older than the live source.
        run("printf 'inventory:v2\n' >/data/ticket; printf 'later\n' >/data/after-snapshot",
            *mount(source, "/data", writable=True))

        # Separately prove that a checksum mismatch prevents *any* extraction.
        run("cd /artifacts; mkdir bad; cp snapshot.tar snapshot.sha256 bad/; printf damage >>bad/snapshot.tar",
            *mount(archive, "/artifacts", writable=True))
        empty_target = 'test -z "$(ls -A /data)"'
        extract = 'sha256sum -c snapshot.sha256; ' + empty_target + '; tar -xf snapshot.tar -C /data'
        bad = run("cd /artifacts/bad; " + extract, *mount(archive, "/artifacts"),
                  *mount(reject, "/data", writable=True), ok=False)
        require(bad.returncode == 1 and "snapshot.tar: FAILED" in bad.stdout,
                "Expected exact checksum rejection, not an unrelated Docker failure")
        run(empty_target, *mount(reject, "/data"))

        start = time.monotonic()
        run("cd /artifacts; " + extract, *mount(archive, "/artifacts"),
            *mount(target, "/data", writable=True))
        after = run(list_files, *mount(target, "/data")).stdout
        seconds = time.monotonic() - start
        require(after == before, "Restored file names or contents differ from the snapshot")
        require(run(list_files, *mount(source, "/data")).stdout != after,
                "Restore unexpectedly reads the changed source")
        run("test \"$(cat /data/ticket)\" = 'inventory:v1'; test ! -e /data/after-snapshot",
            *mount(target, "/data"))
        print(f"PASS: two files match by name and SHA-256; changed source excluded; "
              f"corrupted archive rejected before writes; restore and digest check {seconds:.2f}s locally.")
    finally:
        for container in docker("ps", "-aq", "--filter", f"label={selector}").stdout.splitlines():
            info = json.loads(docker("container", "inspect", container).stdout)[0]
            require(info["Config"]["Labels"].get(LABEL) == token, "Refusing unrelated container cleanup")
            docker("container", "rm", "-f", container)
        for name in reversed(names):
            volume = inspect_volume(name)
            if volume:
                require(owned(volume), "Refusing unrelated volume cleanup")
                docker("volume", "rm", name)
        require(not docker("volume", "ls", "-q", "--filter", f"label={selector}").stdout.strip(),
                "Fixture volumes remain")
        require(not docker("ps", "-aq", "--filter", f"label={selector}").stdout.strip(),
                "Fixture containers remain")
        print("Cleanup verified: only owned test resources; no host mounts or ports.")


if __name__ == "__main__":
    main()
