"""Model a job launched with a sparse environment; no scheduler is started."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


@unittest.skipUnless(os.name == "posix", "The fixture uses POSIX shell semantics.")
class SparseJobTest(unittest.TestCase):
    def test_sparse_job_needs_both_working_directory_and_command_resolution(self):
        with tempfile.TemporaryDirectory(prefix="training-sparse-job-") as directory:
            root = Path(directory)
            app = root / "app"
            commands = root / "commands"
            for folder in (app, commands):
                folder.mkdir()
            (app / "input.txt").write_text("inventory\n", encoding="utf-8")
            helper = commands / "training-report"
            helper.write_text(
                '#!/bin/sh\nIFS= read -r value < "$1" || exit 65\nprintf "report:%s\\n" "$value"\n',
                encoding="utf-8",
            )
            helper.chmod(0o700)

            def run(command_name, cwd, path):
                return subprocess.run(
                    ["/bin/sh", "-c", '"$1" ./input.txt', "job", command_name],
                    cwd=cwd, env={"PATH": str(path), "LC_ALL": "C"},
                    capture_output=True, text=True, timeout=5, check=False,
                )

            interactive = run(helper.name, app, commands)
            self.assertEqual((interactive.returncode, interactive.stdout), (0, "report:inventory\n"))
            sparse = root / "empty-path"
            sparse.mkdir()
            missing_command = run(helper.name, app, sparse)
            self.assertEqual((missing_command.returncode, missing_command.stdout), (127, ""))
            wrong_directory = run(helper, root, sparse)
            self.assertEqual((wrong_directory.returncode, wrong_directory.stdout), (65, ""))
            repaired = run(helper, app, sparse)
            self.assertEqual((repaired.returncode, repaired.stdout), (0, "report:inventory\n"))


if __name__ == "__main__":
    unittest.main()
