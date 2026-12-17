from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from check_training import ROOT, check_curriculum


class CurriculumCoverageTests(unittest.TestCase):
    def setUp(self):
        catalog = json.loads((ROOT / "courses.json").read_text(encoding="utf-8-sig"))
        self.courses = [course for section in catalog["sections"] for course in section["courses"]]
        self.matrix = (ROOT / "CURRICULUM.md").read_text(encoding="utf-8")

    def validate(self, text, courses=None, evidence=None):
        with TemporaryDirectory(prefix="training-curriculum-") as directory:
            path = Path(directory) / "curriculum.md"
            path.write_text(text, encoding="utf-8")
            if evidence is None:
                return check_curriculum(courses or self.courses, path)
            evidence_path = Path(directory) / "evidence.md"
            evidence_path.write_text(evidence, encoding="utf-8")
            return check_curriculum(courses or self.courses, path, evidence_path)

    def test_current_matrix_tracks_every_course(self):
        self.assertEqual(self.validate(self.matrix), [])

    def test_missing_or_reordered_course_is_rejected(self):
        rows = self.matrix.splitlines()
        row = next(line for line in rows if line.startswith("| multitenant-saas |"))
        missing = rows.copy()
        missing.remove(row)
        reordered = rows.copy()
        pos = reordered.index(row)
        reordered[pos - 1], reordered[pos] = reordered[pos], reordered[pos - 1]
        for invalid in (missing, reordered):
            with self.subTest(invalid=invalid is missing):
                self.assertIn("curriculum rows must match catalog IDs in order",
                              self.validate("\n".join(invalid)))

    def test_hidden_course_cannot_be_labeled_local_or_linked(self):
        # Synthetic hidden fixture: every catalog course is currently listed.
        courses = deepcopy(self.courses)
        next(course for course in courses if course["id"] == "nextjs")["live"] = False
        row = next(line for line in self.matrix.splitlines() if line.startswith("| nextjs |"))
        hidden_row = ("| nextjs | App Router and server-client boundaries | "
                      "Offline practice | Hidden | Publication review |")
        hidden = self.matrix.replace(row, hidden_row, 1)
        evidence = (ROOT / "LEARNER-EVIDENCE.md").read_text(encoding="utf-8")
        evidence_row = next(line for line in evidence.splitlines()
                            if line.startswith("| nextjs |"))
        evidence = evidence.replace(
            evidence_row,
            "| nextjs | Hidden | Offline practice | Result pending | Publication review |", 1)
        self.assertEqual(self.validate(hidden, courses, evidence), [])
        labeled = hidden.replace("| Hidden |", "| Local |", 1)
        linked = hidden.replace("App Router and server-client boundaries",
                                "[App Router](./nextjs.html)", 1)
        self.assertIn("nextjs: curriculum evidence level does not match catalog visibility",
                      self.validate(labeled, courses, evidence))
        self.assertIn("nextjs: hidden curriculum row must be plain text without links or URLs",
                      self.validate(linked, courses, evidence))

    def test_catalog_aligned_level_still_requires_matching_evidence(self):
        row = next(line for line in self.matrix.splitlines() if line.startswith("| dsa-testing |"))
        wrong_level = row.replace("| Local |", "| Shared |", 1)
        self.assertNotEqual(row, wrong_level)
        changed = self.matrix.replace(row, wrong_level, 1)
        self.assertIn("dsa-testing: curriculum evidence level disagrees with the learner checklist",
                      self.validate(changed))
