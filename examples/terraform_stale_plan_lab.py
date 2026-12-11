"""Observe Terraform saved-plan rejection using disposable local synthetic state."""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory


def exercise(terraform):
    module = Path(__file__).resolve().parent / "terraform-offline" / "main.tf"
    # Do not inherit cloud credentials, TF_CLI_ARGS, or TF_VAR_* overrides.
    env = {
        key: os.environ[key]
        for key in ("PATH", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT")
        if key in os.environ
    }
    with TemporaryDirectory(prefix="training-local-plan-") as scratch:
        workspace = Path(scratch)
        config = workspace / "terraform.rc"
        config.write_text("", encoding="utf-8")
        env.update(
            CHECKPOINT_DISABLE="1",
            TF_CLI_CONFIG_FILE=str(config),
            TF_IN_AUTOMATION="1",
            TF_INPUT="0",
            TMPDIR=scratch,
            TMP=scratch,
            TEMP=scratch,
        )
        shutil.copyfile(module, workspace / "main.tf")

        def run(*args, stale=False):
            result = subprocess.run(
                [terraform, args[0], "-no-color", *args[1:]],
                cwd=workspace,
                env=env,
                capture_output=True,
                encoding="utf-8",
                timeout=30,
                check=False,
            )
            if stale:
                if result.returncode == 0 or "Saved plan is stale" not in result.stderr:
                    raise RuntimeError("Expected a stale-plan rejection:\n" + result.stderr)
            elif result.returncode != 0:
                raise RuntimeError(f"Terraform {args[0]} failed:\n{result.stderr}")
            return result.stdout

        def environment():
            return json.loads(run("output", "-json", "release_target"))["environment"]

        run("init", "-backend=false")
        run("apply", "-auto-approve", "-var=environment=development")
        before = environment()
        run("plan", "-out=reviewed.plan", "-var=environment=staging")
        run(
            "plan",
            "-out=intervening.plan",
            "-var=environment=development",
            "-replace=terraform_data.release_target",
        )
        run("apply", "intervening.plan")
        run("apply", "reviewed.plan", stale=True)
        after_stale = environment()
        run("plan", "-out=fresh.plan", "-var=environment=staging")
        # Synthetic lab replay only. In a real pipeline, review and approve this new plan.
        run("apply", "fresh.plan")
        after_fresh = environment()
        result = {
            "initial_environment": before,
            "old_plan": "rejected as stale",
            "after_stale_attempt": after_stale,
            "after_fresh_plan": after_fresh,
        }
        if (before, after_stale, after_fresh) != ("development", "development", "staging"):
            raise RuntimeError(f"Unexpected Terraform state: {result}")
        return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--terraform", default="terraform", help="Terraform binary path or name.")
    args = parser.parse_args()
    binary = shutil.which(args.terraform)
    if binary is None:
        parser.error("Terraform executable not found; install Terraform or pass --terraform.")
    print(json.dumps(exercise(str(Path(binary).resolve())), indent=2))


if __name__ == "__main__":
    main()
