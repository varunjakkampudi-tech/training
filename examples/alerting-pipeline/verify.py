"""Exercise an actual Prometheus → Alertmanager → webhook pipeline offline."""
from pathlib import Path
import subprocess
from uuid import uuid4

NODE = "node@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5"
PROMETHEUS = "quay.io/prometheus/prometheus@sha256:9332054523223e2ddc18d8101799d54a4a8d823b030c53216f063a6c117773cd"
ALERTMANAGER = "quay.io/prometheus/alertmanager@sha256:03d4e362b9948eee910802ddac55f9175b320862a2de1fdef5206c3213875a09"
LAB = Path(__file__).resolve().parent
ROUTE = LAB.parent / "alertmanager-routing" / "alertmanager.yml"


def docker(*args, check=True, timeout=25):
    return subprocess.run(
        ["docker", *args], check=check, capture_output=True, text=True,
        encoding="utf-8", errors="replace", timeout=timeout,
    )


def mount(source, target):
    return f"type=bind,source={source},target={target},readonly"


def main():
    for image in (NODE, PROMETHEUS, ALERTMANAGER):
        if docker("image", "inspect", image, check=False).returncode:
            raise SystemExit(f"Missing pinned image {image}; use the documented setup.")
    for source in (ROUTE, LAB / "verify.mjs", LAB / "rules.yml", LAB / "prometheus.yml"):
        if not source.is_file():
            raise SystemExit(f"Missing {source.name}; use the course's file layout.")
    name = "training-alerting-pipeline-" + uuid4().hex[:10]
    fixture, manager, prom = (f"{name}-{part}" for part in ("fixture", "manager", "prom"))
    common = ("run", "--detach", "--pull", "never", "--cap-drop", "ALL", "--read-only")
    net = ("--network", f"container:{fixture}", "--user", "65534:65534")
    try:
        docker(
            *common, "--network", "none", "--user", "1000:1000", "--name", fixture,
            "--mount", mount(LAB / "verify.mjs", "/verify.mjs"), NODE, "node", "/verify.mjs",
        )
        docker(
            *common, *net, "--name", manager, "--mount", mount(ROUTE, "/alertmanager.yml"),
            "--tmpfs", "/state:rw,size=32m,mode=1777",
            ALERTMANAGER, "--config.file=/alertmanager.yml", "--storage.path=/state",
            "--web.listen-address=127.0.0.1:9093", "--cluster.listen-address=",
        )
        docker(
            *common, *net, "--name", prom,
            "--mount", mount(LAB / "prometheus.yml", "/etc/prometheus/prometheus.yml"),
            "--mount", mount(LAB / "rules.yml", "/etc/prometheus/rules.yml"),
            "--tmpfs", "/metrics-db:rw,size=64m,mode=1777",
            PROMETHEUS, "--config.file=/etc/prometheus/prometheus.yml",
            "--storage.tsdb.path=/metrics-db", "--web.listen-address=127.0.0.1:9090",
        )
        status = docker("wait", fixture, timeout=185).stdout.strip()
        if status != "0":
            for container in (fixture, manager, prom):
                log = docker("logs", "--tail", "30", container, check=False)
                print(log.stdout.strip(), log.stderr.strip())
            raise SystemExit("Alerting pipeline verification did not pass.")
        print(docker("logs", fixture).stdout.strip())
        print("Scope: real Prometheus and Alertmanager, synthetic metrics, isolated local webhook.")
    except subprocess.CalledProcessError as exc:
        raise SystemExit(exc.stderr.strip() or f"Docker exited with {exc.returncode}") from exc
    except subprocess.TimeoutExpired as exc:
        raise SystemExit("Timed out waiting for the isolated lab") from exc
    finally:
        docker("rm", "-f", prom, manager, fixture, check=False)


if __name__ == "__main__":
    main()
