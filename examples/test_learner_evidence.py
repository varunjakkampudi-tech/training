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

    def validate(self, text):
        with TemporaryDirectory(prefix="training-evidence-test-") as directory:
            temporary = Path(directory) / "evidence.md"
            temporary.write_text(text, encoding="utf-8")
            return check_evidence(self.courses, temporary)

    def test_current_evidence_lines_up_with_catalog(self):
        self.assertEqual(self.validate(self.matrix), [])

    def test_dropped_row_is_rejected(self):
        rows = self.matrix.splitlines()
        result = self.validate("\n".join(row for row in rows if not row.startswith("| materialui |")))
        self.assertIn("learner evidence rows must match catalog IDs in order", result)

    def test_hidden_course_cannot_be_changed_to_local(self):
        result = self.validate(self.matrix.replace("| nextjs | Hidden |", "| nextjs | Local |"))
        self.assertIn("nextjs: learner evidence scope does not match catalog visibility", result)

    def test_hidden_course_cannot_gain_a_link(self):
        result = self.validate(self.matrix.replace("| nextjs | Hidden | No dedicated execution entry here",
                                                   "| nextjs | Hidden | [Guide](./nextjs.html)"))
        self.assertIn("nextjs: hidden evidence row must use plain text without links or URLs", result)

    def test_hidden_other_columns_reject_absolute_links_and_plain_urls(self):
        no_link = "Record the requirements without changing visibility"
        for address in ("[Guide](https://example.com/nextjs.html)",
                        "<https://example.com/nextjs.html>",
                        "https://example.com/nextjs.html",
                        "www.example.com/nextjs"):
            with self.subTest(address=address):
                result = self.validate(self.matrix.replace(no_link, address))
                self.assertIn("nextjs: hidden evidence row must use plain text without links or URLs", result)

    def test_missing_anchor_and_missing_owner_link_are_rejected(self):
        result = self.validate(self.matrix.replace("#typeahead-lab", "#does-not-exist")
                               .replace("[Optimistic board](./react.html#optimistic-recovery-lab)", "No owner"))
        self.assertIn("javascript: missing evidence fragment ./javascript.html#does-not-exist", result)
        self.assertIn("react: reproducible evidence needs an owner link", result)
