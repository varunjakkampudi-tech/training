"""Compare integration strategies in a new, remote-free Git fixture."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


class GitTopology(unittest.TestCase):
    def setUp(self):
        workspace = tempfile.TemporaryDirectory(prefix="training-git-topology-")
        self.addCleanup(workspace.cleanup)
        outside = Path(workspace.name).resolve()
        self.repo = outside / "fixture"
        self.repo.mkdir()
        template = outside / "empty-template"
        template.mkdir()
        hooks = outside / "empty-hooks"
        hooks.mkdir()
        self.git_env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
        self.git_env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull, LC_ALL="C")
        self.options = ["-c", f"core.hooksPath={hooks}", "-c", "commit.gpgSign=false",
                        "-c", "core.autocrlf=false", "-c", "user.name=Training",
                        "-c", "user.email=training@example.invalid"]
        self.git("init", "--quiet", "--initial-branch=main", f"--template={template}")
        self.base = self.commit("baseline.txt", "baseline", "Base")
        self.git("switch", "-c", "topic")
        self.topic_first = self.commit("route.txt", "route", "Add route")
        self.topic_tip = self.commit("route-test.txt", "route test", "Add test")
        self.git("switch", "main")
        self.main_tip = self.commit("ops.txt", "ops", "Add operator note")
        self.assertEqual(self.git("remote"), "")

    def git(self, *args, expected=0):
        result = subprocess.run(["git", *self.options, *args], cwd=self.repo,
                                env=self.git_env, encoding="utf-8", timeout=15,
                                capture_output=True, check=False)
        self.assertEqual(result.returncode, expected, result.stdout + result.stderr)
        return result.stdout.strip()

    def commit(self, path, text, subject):
        (self.repo / path).write_text(text + "\n", encoding="utf-8", newline="\n")
        self.git("add", "--", path)
        self.git("commit", "--quiet", "-m", subject)
        return self.oid("HEAD")

    def oid(self, rev):
        return self.git("rev-parse", "--verify", rev)

    def tree(self, rev):
        return self.oid(rev + "^{tree}")

    def parents(self, rev):
        return self.git("show", "-s", "--format=%P", rev).split()

    def equivalent_content(self, rev):
        self.assertEqual(set(self.git("ls-tree", "--name-only", rev).splitlines()),
                         {"baseline.txt", "ops.txt", "route.txt", "route-test.txt"})
        for path, expected in (("baseline.txt", "baseline"), ("ops.txt", "ops"),
                               ("route.txt", "route"), ("route-test.txt", "route test")):
            self.assertEqual(self.git("show", f"{rev}:{path}"), expected)

    def expect_recovery(self, landed, preintegration_tree):
        head = self.oid("HEAD")
        self.assertEqual(self.parents(head), [landed])
        self.assertEqual(self.tree(head), preintegration_tree)
        self.assertEqual(self.oid("topic"), self.topic_tip)
        self.assertEqual(self.git("remote"), "")
        self.assertEqual(self.git("status", "--porcelain"), "")
        self.git("merge-base", "--is-ancestor", landed, head)

    def merge(self):
        self.git("merge", "--no-ff", "-m", "Integrate topic", "topic")
        landed = self.oid("HEAD")
        self.assertEqual(self.parents(landed), [self.main_tip, self.topic_tip])
        self.equivalent_content(landed)
        return landed

    def test_merge_has_two_parents_and_revert_keeps_landed_ancestor(self):
        landed = self.merge()
        self.git("revert", "--no-edit", "-m", "1", landed)
        self.expect_recovery(landed, self.tree(self.main_tip))
        # Git still sees topic as integrated: it does not reapply the same ancestor.
        reverted = self.oid("HEAD")
        self.git("merge", "--no-edit", "topic")
        self.assertEqual(self.oid("HEAD"), reverted)

    def test_squash_has_one_parent_without_original_topic_ancestry(self):
        self.git("merge", "--squash", "topic")
        self.assertEqual(self.oid("HEAD"), self.main_tip)
        self.git("commit", "--quiet", "-m", "Squash topic")
        landed = self.oid("HEAD")
        self.assertEqual(self.parents(landed), [self.main_tip])
        self.equivalent_content(landed)
        self.git("merge-base", "--is-ancestor", self.topic_tip, landed, expected=1)
        self.git("revert", "--no-edit", landed)
        self.expect_recovery(landed, self.tree(self.main_tip))

    def test_rebase_copy_replays_two_changed_ids_then_fast_forwards(self):
        self.git("switch", "-c", "topic-copy", "topic")
        self.git("rebase", "--no-autostash", "main")
        replayed_tip = self.oid("HEAD")
        replayed_first = self.oid("HEAD^")
        self.assertEqual(self.parents(replayed_tip), [replayed_first])
        self.assertEqual(self.parents(replayed_first), [self.main_tip])
        self.assertNotEqual(replayed_tip, self.topic_tip)
        self.assertNotEqual(replayed_first, self.topic_first)
        self.git("switch", "main")
        self.git("merge", "--ff-only", "topic-copy")
        self.assertEqual(self.oid("HEAD"), replayed_tip)
        self.equivalent_content(replayed_tip)
        self.git("revert", "--no-commit", replayed_tip, replayed_first)
        self.git("commit", "--quiet", "-m", "Revert both replayed commits")
        self.expect_recovery(replayed_tip, self.tree(self.main_tip))

    def test_wrong_merge_mainline_recovers_topic_tree_not_main_tree(self):
        landed = self.merge()
        self.git("revert", "--no-edit", "-m", "2", landed)
        self.expect_recovery(landed, self.tree(self.topic_tip))
        self.assertNotEqual(self.tree("HEAD"), self.tree(self.main_tip))


if __name__ == "__main__":
    unittest.main(verbosity=2)
