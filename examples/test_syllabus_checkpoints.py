from copy import deepcopy
import json
from pathlib import Path
import unittest

from build_syllabus_index import checkpoint_groups, document

ROOT = Path(__file__).resolve().parents[1]


class SubtopicEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads((ROOT / "courses.json").read_text(encoding="utf-8-sig"))
        self.data = json.loads((ROOT / "syllabus-checkpoints.json").read_text(encoding="utf-8"))
        self.text = (ROOT / "SYLLABUS-DEPTH-AUDIT.md").read_text(encoding="utf-8")

    def test_baseline_retains_full_catalog_and_labels_partial_audit(self):
        result = document(self.catalog, self.text, self.data)
        listed = {course["id"] for group in self.catalog["sections"]
                  for course in group["courses"] if course["live"]}
        self.assertEqual(set(self.data), listed)
        self.assertEqual(result.count("data-course="), len(listed))
        self.assertEqual(result.count("<summary>Subtopic evidence</summary>"), len(listed))
        self.assertEqual(result.count("data-state="), sum(len(rows) for rows in self.data.values()))
        self.assertIn('href="./ai-engineering.html#lab"', result)
        self.assertEqual(result.count("No subtopic audit recorded yet."), 0)
        self.assertIn("No course is signed off", result)
        self.assertIn('href="./gcp-observability.html#gcp-incident-lab"', result)
        self.assertIn('href="./postgresql-booking.html#point-in-time-recovery"', result)
        self.assertIn('href="./cicd-infrastructure.html#release-provenance-lab"', result)
        self.assertIn('data-course="nextjs"', result)

    def test_hidden_and_unrecognized_course_ids_are_rejected(self):
        # Synthetic hidden fixture: every catalog course is currently listed.
        catalog = deepcopy(self.catalog)
        next(course for section in catalog["sections"] for course in section["courses"]
             if course["id"] == "nextjs")["live"] = False
        for slug in ("nextjs", "unknown", "../private"):
            with self.subTest(slug=slug), self.assertRaisesRegex(ValueError, "listed public"):
                checkpoint_groups(catalog, {slug: self.data["react"]})

    def test_only_verified_statuses_may_use_a_valid_evidence_anchor(self):
        for status, anchor in (("verified-local", None), ("verified-local", "../a"),
                               ("verified-hosted", None), ("verified-hosted", "../a"),
                               ("open", "reload-receipt-lab")):
            data = deepcopy(self.data)
            data["react"][-1][2:4] = [status, anchor]
            with self.subTest(status=status, anchor=anchor), self.assertRaises(ValueError):
                checkpoint_groups(self.catalog, data)

    def test_local_result_requires_a_visible_reproduction_recipe(self):
        data = deepcopy(self.data)
        output = checkpoint_groups(self.catalog, data)["react"]
        self.assertIn("node --test examples/react-system-reload.test.mjs", output)
        data["react"][-1][5] = None
        with self.assertRaisesRegex(ValueError, "requires a reproduction recipe"):
            checkpoint_groups(self.catalog, data)

    def test_hosted_results_are_labeled_and_require_a_recipe(self):
        data = deepcopy(self.data)
        output = checkpoint_groups(self.catalog, data)["linux"]
        self.assertIn('data-state="verified-hosted"', output)
        self.assertIn("Hosted result recorded", output)
        self.assertIn('href="./linux.html#systemd-user-lifecycle">Hosted exercise', output)
        data["linux"][-1][5] = None
        with self.assertRaisesRegex(ValueError, "requires a reproduction recipe"):
            checkpoint_groups(self.catalog, data)

    def test_duplicate_missing_and_invented_states_are_rejected(self):
        candidates = []
        data = deepcopy(self.data); data["react"].pop(0); candidates.append(data)
        data = deepcopy(self.data); data["react"][1][1] = data["react"][0][1]; candidates.append(data)
        data = deepcopy(self.data); data["react"][0][2] = "mastered"; candidates.append(data)
        for data in candidates:
            with self.assertRaises(ValueError):
                checkpoint_groups(self.catalog, data)

    def test_summary_escapes_title_and_scope(self):
        data = deepcopy(self.data)
        data["react"][0][1] = "<script>unsafe</script>"
        data["react"][0][4] = "<strong>unsafe</strong>"
        output = checkpoint_groups(self.catalog, data)["react"]
        self.assertIn("&lt;script&gt;", output)
        self.assertIn("&lt;strong&gt;", output)
        self.assertNotIn("<script>", output)
