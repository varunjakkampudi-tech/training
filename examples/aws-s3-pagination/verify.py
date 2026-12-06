"""Verify real AWS CLI pagination against a disposable, offline S3 fixture."""
import json
from pathlib import Path
import subprocess
import time
from uuid import uuid4

NODE_IMAGE = "node@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5"
CLI_IMAGE = "public.ecr.aws/aws-cli/aws-cli@sha256:60216609894490414bd7b7e59738bd5fccbc885d131dd2d862c704766307c25d"
FIXTURE = Path(__file__).with_name("fixture.mjs")
EXPECTED = [f"jobs/2026-{month:02d}/report.csv" for month in range(1, 6)]


def docker(*args, check=True):
    return subprocess.run(
        ["docker", *args], check=check, text=True, encoding="utf-8",
        capture_output=True, timeout=35,
    )


def require(condition, message):
    if not condition:
        raise ValueError(message)


def main():
    for image in (NODE_IMAGE, CLI_IMAGE):
        if docker("image", "inspect", image, check=False).returncode != 0:
            raise RuntimeError(f"Required image is missing: {image}. See the AWS lab setup.")
    name = "training-aws-pagination-" + uuid4().hex[:12]
    try:
        docker(
            "run", "--pull", "never", "--detach", "--rm", "--network", "none",
            "--name", name, "--user", "1000:1000", "--read-only", "--cap-drop", "ALL",
            "--mount", f"type=bind,source={FIXTURE.resolve()},target=/fixture.mjs,readonly",
            NODE_IMAGE, "node", "/fixture.mjs",
        )
        readiness_js = ("fetch('http://127.0.0.1:8123/ready')"
                        ".then(r=>{if(!r.ok)process.exit(1)})"
                        ".catch(()=>process.exit(1))")
        for _ in range(25):
            if docker("exec", name, "node", "-e", readiness_js, check=False).returncode == 0:
                break
            time.sleep(0.2)
        else:
            raise RuntimeError("S3 fixture did not become ready")

        def cli(*args, check=True):
            return docker(
                "run", "--pull", "never", "--rm", "--network", f"container:{name}",
                "--cap-drop", "ALL", "--env", "AWS_EC2_METADATA_DISABLED=true",
                "--env", "AWS_CONFIG_FILE=/dev/null",
                "--env", "AWS_SHARED_CREDENTIALS_FILE=/dev/null", CLI_IMAGE,
                "--endpoint-url", "http://127.0.0.1:8123", "--region", "us-east-1",
                "--no-sign-request", "--output", "json", "s3api", "list-objects-v2",
                "--bucket", "training-fixture", "--prefix", "jobs/", *args, check=check,
            )

        def keys(payload):
            return [row["Key"] for row in payload["Contents"]]

        direct = json.loads(cli("--no-paginate", "--max-keys", "2").stdout)
        require(keys(direct) == EXPECTED[:2], "Raw page did not match the first two keys")
        require(direct["IsTruncated"] and direct["NextContinuationToken"],
                "Raw page omitted its continuation token")
        next_page = json.loads(cli("--no-paginate", "--max-keys", "2",
                                   "--continuation-token", direct["NextContinuationToken"]).stdout)
        require(keys(next_page) == EXPECTED[2:4], "Service continuation returned the wrong page")

        aggregate = json.loads(cli("--page-size", "2").stdout)
        require(keys(aggregate) == EXPECTED, "CLI auto-pagination missed or duplicated keys")

        collected = []
        batches = []
        token = None
        for index in range(3):
            extra = ("--starting-token", token) if token else ()
            resumed = json.loads(cli("--page-size", "2", "--max-items", "2", *extra).stdout)
            batch = keys(resumed)
            batches.append(len(batch))
            collected.extend(batch)
            token = resumed.get("NextToken")
            require(bool(token) == (index < 2), "CLI resume stopped too early or too late")
        require(collected == EXPECTED and batches == [2, 2, 1],
                "CLI resume missed, duplicated or reordered keys")

        bad = cli("--no-paginate", "--max-keys", "2",
                  "--continuation-token", "not-a-fixture-token", check=False)
        require(bad.returncode != 0 and "InvalidArgument" in bad.stderr,
                "Invalid token did not surface a service error")
        print("PASS: raw 2-key page + continuation; automatic 5; CLI resume 2+2+1; invalid token rejected")
        print("Scope: real AWS CLI in Docker without egress, against a synthetic loopback S3 fixture.")
    finally:
        docker("stop", "--time", "2", name, check=False)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as exc:
        raise SystemExit(exc.stderr.strip() or f"Docker command failed with exit {exc.returncode}") from exc
