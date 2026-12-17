"""Run the exact Bash blocks published in the Git course."""
import html
from pathlib import Path
import re
import subprocess
import tempfile
import unittest

from command_workshop_env import workshop_env


class ReleaseLesson(unittest.TestCase):
    def test_first_commit_through_hotfix(self):
        page = (Path(__file__).resolve().parents[1] / "git-team-workflows.html").read_text()
        blocks = re.findall(r'<pre data-lab tabindex="0"><code>(.*?)</code>', page, re.S)
        self.assertEqual(len(blocks), 9)
        script = "\n".join(map(html.unescape, blocks))
        script = script.replace("git merge --no-edit main", """
git merge --no-edit main || test "$?" = 1
test "$(git status --short)" = 'UU routes.txt'
""")
        script += """
test "$(git ls-tree --name-only v1.0.1)" = $'.gitignore\\nroutes.txt'
test "$(git show v1.0.1:routes.txt)" = billing=oncall
test "$(git show HEAD:routes.txt)" = $'billing=oncall\\nrefunds=review'
test "$(git rev-parse HEAD^2)" = "$(git rev-parse main)"
test -f local.log
test -z "$(git status --short)"
"""
        with tempfile.TemporaryDirectory() as directory:
            env = workshop_env(Path(directory))
            env.update(TMPDIR=directory, GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL="/dev/null")
            result = subprocess.run(["bash", "-eu"], input=script, text=True, env=env,
                                    cwd=directory, capture_output=True, timeout=30)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
