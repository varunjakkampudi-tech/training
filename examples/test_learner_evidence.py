from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from check_training import ROOT, check_evidence


class EvidenceChecklistTests(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads((ROOT / "courses.json").read_text(encoding="utf-8-sig"))
        self.courses = [course for section in self.catalog["sections"] for course in section["courses"]]
        self.matrix = (ROOT / "LEARNER-EVIDENCE.md").read_text(encoding="utf-8")

    def validate(self, text, courses=None):
        with TemporaryDirectory(prefix="training-evidence-test-") as directory:
            temporary = Path(directory) / "evidence.md"
            temporary.write_text(text, encoding="utf-8")
            return check_evidence(courses or self.courses, temporary)

    def hidden_fixture(self):
        # Synthetic hidden fixture: every catalog course is currently listed.
        courses = deepcopy(self.courses)
        next(course for course in courses if course["id"] == "nextjs")["live"] = False
        row = next(line for line in self.matrix.splitlines()
                   if line.startswith("| nextjs |"))
        matrix = self.matrix.replace(
            row,
            "| nextjs | Hidden | Offline practice | Result pending | Publication review |", 1)
        return courses, matrix

    def replace_hidden_cell(self, cell, value):
        courses, matrix = self.hidden_fixture()
        rows = matrix.splitlines()
        matches = [index for index, row in enumerate(rows) if row.startswith("| nextjs |")]
        self.assertEqual(len(matches), 1)
        index = matches[0]
        fields = rows[index].split("|")
        fields[cell + 1] = f" {value} "
        rows[index] = "|".join(fields)
        return courses, "\n".join(rows)

    def test_current_evidence_lines_up_with_catalog(self):
        self.assertEqual(self.validate(self.matrix), [])

    def test_dropped_row_is_rejected(self):
        rows = self.matrix.splitlines()
        result = self.validate("\n".join(row for row in rows if not row.startswith("| materialui |")))
        self.assertIn("learner evidence rows must match catalog IDs in order", result)

    def test_hidden_course_cannot_be_changed_to_local(self):
        result = self.validate(*reversed(self.replace_hidden_cell(1, "Local")))
        self.assertIn("nextjs: learner evidence scope does not match catalog visibility", result)

    def test_hidden_course_cannot_gain_a_link(self):
        result = self.validate(*reversed(self.replace_hidden_cell(2, "[Guide](./nextjs.html)")))
        self.assertIn("nextjs: hidden evidence row must use plain text without links or URLs", result)

    def test_hidden_other_columns_reject_absolute_links_and_plain_urls(self):
        for address in ("[Guide](https://example.com/nextjs.html)",
                        "<https://example.com/nextjs.html>",
                        "https://example.com/nextjs.html",
                        "www.example.com/nextjs"):
            with self.subTest(address=address):
                result = self.validate(*reversed(self.replace_hidden_cell(3, address)))
                self.assertIn("nextjs: hidden evidence row must use plain text without links or URLs", result)

    def test_missing_anchor_and_missing_owner_link_are_rejected(self):
        row = next(line for line in self.matrix.splitlines() if line.startswith("| react |"))
        fields = row.split("|")
        self.assertIn("[", fields[3])
        fields[3] = " No owner "
        without_owner = self.matrix.replace(row, "|".join(fields), 1)
        result = self.validate(without_owner.replace("#typeahead-lab", "#does-not-exist", 1))
        self.assertIn("javascript: missing evidence fragment ./javascript.html#does-not-exist", result)
        self.assertIn("react: reproducible evidence needs an owner link", result)
