from copy import deepcopy
import json
import unittest

from build_practice_index import ROOT, SEPARATOR, document, get_rows, inline


class PracticeIndexTests(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads((ROOT / "courses.json").read_text(encoding="utf-8-sig"))
        self.evidence = (ROOT / "LEARNER-EVIDENCE.md").read_text(encoding="utf-8")

    def test_all_and_only_listed_courses_in_exact_order(self):
        rendered = document(self.catalog, self.evidence)
        upcoming = -1
        for section in self.catalog["sections"]:
            for course in section["courses"]:
                expected = f'data-course="{course["id"]}"'
                if course["live"]:
                    self.assertEqual(rendered.count(expected), 1)
                    next_pos = rendered.index(expected)
                    self.assertGreater(next_pos, upcoming)
                    upcoming = next_pos
                else:
                    self.assertNotIn(expected, rendered)
                    self.assertNotIn(course["href"], rendered)
        self.assertEqual(rendered, (ROOT / "practice.html").read_text(encoding="utf-8"))

    def test_escapes_markup_and_keeps_valid_inline_links(self):
        self.assertEqual(inline("<bad> [Go & learn](./guide.html#lab) \x60a < b\x60"),
                         '&lt;bad&gt; <a href="./guide.html#lab">Go &amp; learn</a> <code>a &lt; b</code>')

    def test_duplicate_and_hidden_evidence_drift_stops_generation(self):
        with self.assertRaisesRegex(ValueError, "duplicate"):
            get_rows(f"{SEPARATOR}\n| alpha | Local | run | result | limit |\n| alpha | Local | run | result | limit |")
        # Synthetic hidden fixture: every catalog course is currently listed.
        catalog = deepcopy(self.catalog)
        next(course for section in catalog["sections"] for course in section["courses"]
             if course["id"] == "nextjs")["live"] = False
        with self.assertRaisesRegex(ValueError, "Visibility mismatch"):
            document(catalog, self.evidence)

    def test_listed_local_evidence_requires_reproduction_link(self):
        lines = self.evidence.splitlines()
        first = next(i for i, line in enumerate(lines) if line.startswith("| dsa-testing |"))
        lines[first] = "| dsa-testing | Local | text only | result | limit |"
        with self.assertRaisesRegex(ValueError, "No runnable guide link"):
            document(self.catalog, "\n".join(lines))
