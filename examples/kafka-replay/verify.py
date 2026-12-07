"""Verify scoped Kafka consumer crash and replay on a local Docker engine."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import uuid

IMAGE = "apache/kafka@sha256:8f325fc00143fed78eabe00b033a86747078bb06edc21345d06651f77ae44f30"
ROOT = Path(__file__).resolve().parent
TOPIC_SCRIPT = "/opt/kafka/bin/kafka-topics.sh"
BOOTSTRAP = ("--bootstrap-server", "127.0.0.1:9092")
LABEL = "tech-learning.kafka-replay"


def command(*args, expected=0, timeout=30):
    result = subprocess.run(args, capture_output=True, text=True, encoding="utf-8",
                            errors="replace", timeout=timeout)
    if result.returncode != expected:
        raise RuntimeError(f"{args[:3]} exited {result.returncode}, expected {expected}: "
                           f"{result.stdout}\n{result.stderr}")
    return result.stdout.strip()


def main():
    host = os.environ.get("DOCKER_HOST")
    if not host or os.environ.get("DOCKER_CONTEXT"):
        host = command("docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}")
    if not host.startswith(("npipe://", "unix://")):
        raise RuntimeError("This lab requires a local Unix socket or Windows named pipe, not a remote engine.")
    command("docker", "image", "inspect", IMAGE)
    if not command("javac", "-version").startswith("javac 21"):
        raise RuntimeError("Use JDK 21 for this pinned exercise.")

    run_id = uuid.uuid4().hex
    name = f"training-kafka-{run_id[:12]}"

    def docker_exec(*args, **kwargs):
        return command("docker", "exec", name, *args, **kwargs)

    def exercise(mode, expected_lines, expected_exit=0):
        output = docker_exec("java", "-cp", "/tmp:/opt/kafka/libs/*", "ReplayExercise", mode,
                             expected=expected_exit)
        lines = [line for line in output.splitlines() if line.startswith("LAB ")]
        if lines != expected_lines:
            raise RuntimeError(f"{mode}: got {lines!r}, expected {expected_lines!r}")
        print(*lines, sep="\n", flush=True)

    try:
        command("docker", "run", "--detach", "--pull", "never", "--name", name,
                "--label", f"{LABEL}={run_id}", "--network", "none", "--hostname", "localhost",
                "--tmpfs", "/etc/kafka/secrets:rw,noexec,nosuid,nodev,size=1m,mode=1777",
                "--tmpfs", "/mnt/shared/config:rw,noexec,nosuid,nodev,size=1m,mode=1777",
                "--tmpfs", "/var/lib/kafka/data:rw,noexec,nosuid,nodev,size=64m,mode=1777",
                "--env", "KAFKA_NODE_ID=1",
                "--env", "KAFKA_PROCESS_ROLES=broker,controller",
                "--env", "KAFKA_LISTENER_SECURITY_PROTOCOL_MAP=PLAINTEXT:PLAINTEXT,CONTROLLER:PLAINTEXT",
                "--env", "KAFKA_CONTROLLER_LISTENER_NAMES=CONTROLLER",
                "--env", "KAFKA_INTER_BROKER_LISTENER_NAME=PLAINTEXT",
                "--env", "KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR=1",
                "--env", "KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS=0",
                "--env", "KAFKA_LOG_DIRS=/var/lib/kafka/data",
                "--env", "KAFKA_LISTENERS=PLAINTEXT://127.0.0.1:9092,CONTROLLER://127.0.0.1:9093",
                "--env", "KAFKA_ADVERTISED_LISTENERS=PLAINTEXT://127.0.0.1:9092",
                "--env", "KAFKA_CONTROLLER_QUORUM_VOTERS=1@127.0.0.1:9093",
                "--env", "KAFKA_AUTO_CREATE_TOPICS_ENABLE=false",
                "--env", "KAFKA_HEAP_OPTS=-Xms256m -Xmx512m", IMAGE)
        inspect = json.loads(command("docker", "inspect", name))[0]
        settings = inspect["HostConfig"]
        if (settings["NetworkMode"] != "none" or settings["PortBindings"] or settings["Privileged"]
                or any(mount["Type"] != "tmpfs" for mount in inspect["Mounts"])):
            raise RuntimeError("The fixture must have no published ports or persistent mounts.")
        deadline = time.monotonic() + 75
        while True:
            if command("docker", "inspect", "--format", "{{.State.Running}}", name) != "true":
                raise RuntimeError("Local Kafka exited before readiness:\n"
                                   + command("docker", "logs", "--tail", "45", name))
            try:
                docker_exec(TOPIC_SCRIPT, *BOOTSTRAP, "--list", timeout=7)
                break
            except (subprocess.TimeoutExpired, RuntimeError) as error:
                if time.monotonic() >= deadline:
                    raise RuntimeError("Local Kafka did not become ready:\n"
                                       + command("docker", "logs", "--tail", "45", name)) from error
                time.sleep(1)
        docker_exec(TOPIC_SCRIPT, *BOOTSTRAP, "--create", "--topic", "support-activity",
                    "--partitions", "1", "--replication-factor", "1")
        with tempfile.TemporaryDirectory(prefix="training-kafka-") as folder:
            target = Path(folder)
            jar = target / "kafka-clients-4.3.2.jar"
            command("docker", "cp", f"{name}:/opt/kafka/libs/{jar.name}", str(jar))
            command("javac", "--release", "21", "-cp", str(jar), "-d", str(target),
                    str(ROOT / "ReplayExercise.java"))
            command("docker", "cp", str(target / "ReplayExercise.class"), f"{name}:/tmp/")

        exercise("seed", ["LAB seeded=3"])
        exercise("apply", ["LAB previous=null delivered=0 event=case-opened effect=new",
                           "LAB committed=1"])
        exercise("interrupt", ["LAB previous=1 delivered=1 event=agent-assigned effect=new"], 23)
        exercise("offset", ["LAB projection-checkpoint=1"])
        exercise("apply", ["LAB previous=1 delivered=1 event=agent-assigned effect=duplicate",
                           "LAB committed=2"])
        exercise("apply", ["LAB previous=2 delivered=2 event=case-closed effect=new",
                           "LAB committed=3"])
        exercise("audit", ["LAB audit=0:case-opened", "LAB audit=1:agent-assigned",
                           "LAB audit=2:case-closed", "LAB audit-checkpoint=null"])
        exercise("offset", ["LAB projection-checkpoint=3"])
        files = docker_exec("ls", "-1", "/tmp/training-replay-projection").splitlines()
        if files != ["0", "1", "2"]:
            raise RuntimeError(f"Expected exactly three synthetic effects; found {files!r}")
        print("PASS: process exit, committed offset, duplicate delivery, projection and isolated audit.")
    finally:
        owned = command("docker", "ps", "-aq", "--filter", f"label={LABEL}={run_id}")
        if owned:
            command("docker", "rm", "-f", *owned.splitlines())
        if command("docker", "ps", "-aq", "--filter", f"label={LABEL}={run_id}"):
            raise RuntimeError("Kafka fixture cleanup failed")
        print("PASS: no labeled fixture containers remain.")


if __name__ == "__main__":
    main()
