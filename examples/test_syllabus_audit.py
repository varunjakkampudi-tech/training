from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from check_training import ROOT, check_syllabus


class SyllabusAuditTests(unittest.TestCase):
    def setUp(self):
        catalog = json.loads((ROOT / "courses.json").read_text(encoding="utf-8-sig"))
        self.courses = [course for section in catalog["sections"] for course in section["courses"]]
        self.source = (ROOT / "SYLLABUS-DEPTH-AUDIT.md").read_text(encoding="utf-8")

    def check(self, contents, courses=None):
        with TemporaryDirectory(prefix="training-syllabus-test-") as folder:
            path = Path(folder) / "syllabus.md"
            path.write_text(contents, encoding="utf-8")
            return check_syllabus(courses or self.courses, path)

    def test_exact_listed_catalog_and_exercise_anchors(self):
        self.assertEqual(self.check(self.source), [])

    def test_dropped_listed_row_is_rejected(self):
        broken = "\n".join(row for row in self.source.splitlines() if not row.startswith("| [typescript]"))
        self.assertIn("syllabus rows must match the listed catalog IDs in order", self.check(broken))

    def test_unlisted_guide_cannot_enter_the_public_map(self):
        # Synthetic hidden fixture: every catalog course is currently listed.
        courses = deepcopy(self.courses)
        next(course for course in courses if course["id"] == "nextjs")["live"] = False
        broken = self.source.replace("[typescript](./typescript.html)", "[nextjs](./nextjs.html)", 1)
        self.assertIn("nextjs: syllabus guide must be the public catalog path",
                      self.check(broken, courses))

    def test_mongodb_cutoff_is_a_link_with_a_separate_unverified_summary(self):
        html = (ROOT / "syllabus-audit.html").read_text(encoding="utf-8")
        _, marker, rest = html.partition('<article data-course="mongodb">')
        self.assertTrue(marker)
        card, _, _ = rest.partition("</article>")
        self.assertIn(
            '<a href="./mongodb.html#oplog-cutoff-lab">Bounded oplog replay lab</a>',
            card,
        )
        self.assertIn(
            "Verify managed/sharded restores, retention continuity, and production RPO/RTO.",
            card,
        )
        self.assertNotIn("[Bounded oplog replay lab]", card)

    def test_current_practice_must_have_a_real_same_course_anchor(self):
        broken = self.source.replace("./typescript.html#ts-capstone", "./typescript.html#nonexistent", 1)
        self.assertIn("typescript: missing or duplicated current exercise anchor", self.check(broken))
        misplaced = self.source.replace("./typescript.html#ts-capstone", "./dsa-testing.html#lab", 1)
        self.assertIn("typescript: current exercise must be on its public guide", self.check(misplaced))

    def test_reference_requires_a_clean_https_link(self):
        broken = self.source.replace("https://www.typescriptlang.org/", "http://www.typescriptlang.org/", 1)
        self.assertIn("typescript: primary reference must be an HTTPS reference link", self.check(broken))
