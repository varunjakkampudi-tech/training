"""Run the exact Bash blocks published in the Git course."""
import html
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest

from command_workshop_env import workshop_env


@unittest.skipUnless(sys.platform.startswith("linux"), "Bash command workshops require Linux or WSL")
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

    def test_patch_exchange(self):
        page = (Path(__file__).resolve().parents[1] / "git-team-workflows.html").read_text()
        blocks = re.findall(r'<code id="patch-(?:demo|send)">(.*?)</code>', page, re.S)
        self.assertEqual(len(blocks), 2)
        script = "\n".join(map(html.unescape, blocks)) + """
test "$(cat service.ini)" = timeout=5
test "$(git show HEAD:service.ini)" = timeout=2
test "$(git rev-parse HEAD@{1})" != "$(git rev-parse HEAD)"
test "$(git rev-parse HEAD@{1}^{tree})" = "$(git rev-parse HEAD^{tree})"
"""
        with tempfile.TemporaryDirectory() as directory:
            env = workshop_env(Path(directory))
            # Alias via environment too: some sandboxes strip repo config files,
            # which would drop the alias the lesson sets with git config.
            env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL="/dev/null",
                       GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="alias.timeline",
                       GIT_CONFIG_VALUE_0="log --oneline --graph")
            result = subprocess.run(["bash", "-eu"], input=script, text=True, env=env,
                                    cwd=directory, capture_output=True, timeout=30)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
