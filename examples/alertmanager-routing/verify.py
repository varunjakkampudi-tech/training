"""Run a real Alertmanager and synthetic webhook, isolated from the network."""
from pathlib import Path
import subprocess
from uuid import uuid4


NODE = "node@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5"
ALERTMANAGER = "quay.io/prometheus/alertmanager@sha256:03d4e362b9948eee910802ddac55f9175b320862a2de1fdef5206c3213875a09"
LAB = Path(__file__).resolve().parent


def docker(*arguments, check=True, timeout=25):
    return subprocess.run(
        ["docker", *arguments], check=check, capture_output=True, text=True,
        encoding="utf-8", errors="replace", timeout=timeout,
    )


def main():
    prefix = "training-alertmanager-" + uuid4().hex[:10]
    receiver, manager = prefix + "-receiver", prefix + "-manager"
    for image in (NODE, ALERTMANAGER):
        if docker("image", "inspect", image, check=False).returncode:
            raise SystemExit(f"Missing pinned image {image}; run the documented setup first.")
    for file in ("verify.mjs", "alertmanager.yml"):
        if not (LAB / file).is_file():
            raise SystemExit(f"Missing {file}; save all three lab files together.")
    try:
        docker(
            "run", "-d", "--pull", "never", "--network", "none", "--cap-drop", "ALL",
            "--read-only", "--user", "1000:1000", "--name", receiver,
            "--mount", f"type=bind,source={LAB / 'verify.mjs'},target=/verify.mjs,readonly",
            NODE, "node", "/verify.mjs",
        )
        docker(
            "run", "-d", "--pull", "never", "--network", f"container:{receiver}",
            "--cap-drop", "ALL", "--read-only", "--user", "65534:65534", "--name", manager,
            "--mount", f"type=bind,source={LAB / 'alertmanager.yml'},target=/alertmanager.yml,readonly",
            "--tmpfs", "/state:rw,size=16m,mode=1777",
            ALERTMANAGER, "--config.file=/alertmanager.yml", "--storage.path=/state",
            "--web.listen-address=127.0.0.1:9093", "--cluster.listen-address=",
        )
        status = docker("wait", receiver, timeout=54).stdout.strip()
        observed = docker("logs", receiver)
        if status != "0":
            print(observed.stderr.strip())
            print(docker("logs", manager).stderr.strip())
            raise SystemExit("Alertmanager lab did not pass.")
        print(observed.stdout.strip())
        print("Scope: real Alertmanager, single instance, private loopback only.")
    except subprocess.CalledProcessError as exc:
        raise SystemExit(exc.stderr.strip() or f"Docker exited with {exc.returncode}") from exc
    finally:
        docker("rm", "-f", manager, receiver, check=False)


if __name__ == "__main__":
    main()
