"""Measure Bash pipeline exit status using only disposable log files."""
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


SYSTEM_PATH = "/usr/bin:/bin"


@unittest.skipUnless(
    sys.platform == "linux" and all(shutil.which(x, path=SYSTEM_PATH) for x in ("bash", "grep", "wc")),
    "requires Linux Bash, grep and wc on the system tool path",
)
class PipelineStatus(unittest.TestCase):
    def test_zero_count_cannot_distinguish_an_empty_result_from_a_failed_read(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "match.log").write_text("ERROR retry\n", encoding="utf-8")
            (root / "quiet.log").write_text("INFO ready\n", encoding="utf-8")
            for filename, count, producer in (
                ("match.log", 1, 0), ("quiet.log", 0, 1), ("missing.log", 0, 2),
            ):
                for mode in ("on", "off"):
                    with self.subTest(filename=filename, mode=mode):
                        result = subprocess.run(
                            ["bash", "--noprofile", "--norc", "-c",
                             'if [[ "$1" == on ]]; then set -o pipefail; else set +o pipefail; fi\n'
                             'grep -F -- ERROR "$2" | wc -l\n'
                             'printf "%s\\n" "$?" "${PIPESTATUS[@]}"\n',
                             "pipeline-lab", mode, filename],
                            cwd=root, env={"PATH": SYSTEM_PATH, "LC_ALL": "C"},
                            capture_output=True, text=True, check=True, timeout=5,
                        )
                        overall = producer if mode == "on" else 0
                        self.assertEqual(
                            [int(value) for value in result.stdout.split()],
                            [count, overall, producer, 0],
                        )
