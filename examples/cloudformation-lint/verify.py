"""Verify a real cfn-lint gate without calling an AWS API."""
from copy import deepcopy
import json
import os
from pathlib import Path
import subprocess
import sys
import sysconfig
from tempfile import TemporaryDirectory


VERSION = "1.61.0"
REGION = "us-east-1"
BASE = Path(__file__).with_name("queue.json")


def run(executable, directory, args):
    env = {key: value for key, value in os.environ.items() if not key.upper().startswith("AWS_")}
    env["AWS_EC2_METADATA_DISABLED"] = "true"
    return subprocess.run([str(executable), *args], cwd=directory, env=env,
                          capture_output=True, text=True, timeout=30, check=False)


def verify():
    if sys.prefix == sys.base_prefix:
        raise RuntimeError("Run with the lab virtual environment, not global Python.")
    executable = Path(sysconfig.get_path("scripts")) / ("cfn-lint.exe" if os.name == "nt" else "cfn-lint")
    baseline = json.loads(BASE.read_text(encoding="utf-8"))
    unknown = deepcopy(baseline)
    unknown["Resources"]["ReceiptsQueue"]["Properties"]["VisiblityTimeout"] = 45
    wrong_type = deepcopy(baseline)
    wrong_type["Resources"]["ReceiptsQueue"]["Properties"]["VisibilityTimeout"] = ["45seconds"]
    scenarios = [
        ("baseline", baseline, None, None),
        ("unknown-property", unknown, "E3002", "VisiblityTimeout"),
        ("wrong-type", wrong_type, "E3012", "VisibilityTimeout"),
    ]
    with TemporaryDirectory(prefix="training-cfn-lint-") as temporary:
        directory = Path(temporary)
        version = run(executable, directory, ["--version"])
        if version.returncode != 0 or version.stdout.split()[-1:] != [VERSION]:
            raise RuntimeError(f"Expected cfn-lint {VERSION}, got {version.stdout} {version.stderr}.")
        config = directory / "isolated.yml"
        config.write_text("{}\n", encoding="utf-8")
        evidence = []
        for name, template, rule, property_name in scenarios:
            path = directory / (name + ".json")
            path.write_text(json.dumps(template, indent=2) + "\n", encoding="utf-8")
            process = run(executable, directory, [
                "--config-file", str(config), "--format", "json", "--regions", REGION, "--template", str(path),
            ])
            try:
                messages = json.loads(process.stdout)
            except json.JSONDecodeError as error:
                raise RuntimeError(f"{name}: no machine-readable result: {process.stderr}") from error
            matches = [
                {"rule": item["Rule"]["Id"], "path": item["Location"]["Path"]}
                for item in messages if item["Level"] == "Error"
            ]
            expected = [] if rule is None else [
                {"rule": rule, "path": ["Resources", "ReceiptsQueue", "Properties", property_name]},
            ]
            # The official CLI uses exit code 2 for error-level results.
            expected_exit = 0 if rule is None else 2
            if (rule is None and messages) or process.returncode != expected_exit or matches != expected:
                raise RuntimeError(f"{name}: unexpected exit {process.returncode}: {messages} {process.stderr}")
            evidence.append({"case": name, "exit": process.returncode, "errors": matches})
    print(json.dumps({"cfn_lint": VERSION, "schema_region": REGION, "cases": evidence}, indent=2))


if __name__ == "__main__":
    verify()
