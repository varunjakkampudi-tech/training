import copy
from html.parser import HTMLParser
import json
from pathlib import Path
import unittest

from build_interview_index import document

ROOT = Path(__file__).resolve().parents[1]


class Markup(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.ids = []
        self.links = []
        self.details = 0
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "a" and "href" in attrs:
            self.links.append(attrs["href"])
        if tag == "details":
            self.details += 1


class InterviewIndexTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog = json.loads((ROOT / "courses.json").read_text(encoding="utf-8-sig"))
        cls.prompts = json.loads((ROOT / "interview-prompts.json").read_text(encoding="utf-8"))

    def test_exact_visible_order_and_no_hidden_links(self):
        markup = Markup(document(self.catalog, self.prompts))
        all_courses = [item for group in self.catalog["sections"] for item in group["courses"]]
        listed = [course for course in all_courses if course["live"]]
        expected = [f'interview-{course["id"]}' for course in listed]
        self.assertEqual([x for x in markup.ids if x.startswith("interview-")], expected)
        self.assertEqual(markup.details, len(listed) + 4)  # two evidence/answer pairs
        for course in all_courses:
            with self.subTest(course=course["id"]):
                self.assertEqual(course["href"] in markup.links, course["live"])
                self.assertEqual("./practice.html#practice-" + course["id"] in markup.links, course["live"])

    def test_incident_mock_is_reachable_and_links_to_existing_labs(self):
        markup = Markup(document(self.catalog, self.prompts))
        self.assertEqual(markup.ids.count("cross-stack-incident"), 1)
        self.assertEqual(markup.links.count("#cross-stack-incident"), 1)
        self.assertIn("./backend-system-design.html#outbox-replay-lab", markup.links)
        self.assertIn("./gcp-observability.html#alert-signal-gaps", markup.links)
        self.assertIn("./frontend-system-design.html#durable-activity-cursor-lab", markup.links)

    def test_release_mock_is_reachable_and_downloads_the_fixture(self):
        markup = Markup(document(self.catalog, self.prompts))
        self.assertEqual(markup.ids.count("release-skew-interview"), 1)
        self.assertEqual(markup.links.count("#release-skew-interview"), 1)
        self.assertIn("./examples/release-skew-interview.test.mjs", markup.links)

    def test_missing_extra_or_blank_case_fails(self):
        key = next(iter(self.prompts))
        missing = copy.deepcopy(self.prompts)
        missing.pop(key)
        extra = {**self.prompts, "not-listed": self.prompts[key]}
        malformed = {**self.prompts, key: {**self.prompts[key], "answer": "  "}}
        for prompts in (missing, extra, malformed):
            with self.assertRaises(ValueError):
                document(self.catalog, prompts)

    def test_text_is_escaped_and_file_is_current(self):
        key = next(iter(self.prompts))
        altered = {**self.prompts, key: {**self.prompts[key], "answer": "<em>example</em>"}}
        rendered = document(self.catalog, altered)
        self.assertIn("&lt;em&gt;example&lt;/em&gt;", rendered)
        self.assertNotIn("<em>example</em>", rendered)
        self.assertEqual((ROOT / "interview-practice.html").read_text(encoding="utf-8"),
                         document(self.catalog, self.prompts))
