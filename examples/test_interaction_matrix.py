"""Static interaction matrix: every route's links/buttons/forms must be real.

Runs in the standard Python suite (unittest discover) that CI executes.
"""
import json
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class Collector(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links, self.buttons, self.forms, self.ids = [], [], [], set()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.add(a["id"])
        if tag == "a":
            self.links.append(a)
        elif tag == "button":
            self.buttons.append(a)
        elif tag == "form":
            self.forms.append(a)


def routes():
    catalog = json.loads((ROOT / "courses.json").read_text(encoding="utf-8"))
    courses = [c for s in catalog["sections"] for c in s["courses"] if c.get("live")]
    pages = [c["href"] for c in courses]
    pages += ["index.html", "learning-path.html", "practice.html",
              "interview-practice.html", "syllabus-audit.html", "404.html"]
    return courses, pages


class InteractionMatrixTest(unittest.TestCase):
    def test_catalog_is_34_live_courses(self):
        courses, _ = routes()
        self.assertEqual(len(courses), 34)

    def test_ui_suite_cohort_matches_catalog(self):
        text = (ROOT / "examples/verify-course-reading-ui.test.mjs").read_text(encoding="utf-8")
        self.assertIn("assert.equal(courses.length, 34,", text)

    def test_no_dummy_interactions_on_any_route(self):
        _, pages = routes()
        problems = []
        for page in pages:
            path = ROOT / page
            self.assertTrue(path.exists(), f"missing route {page}")
            c = Collector()
            c.feed(path.read_text(encoding="utf-8", errors="ignore"))
            for link in c.links:
                href = (link.get("href") or "").strip()
                if href == "" and (link.get("id") or link.get("name")
                                   or "section-title" in (link.get("class") or "")):
                    continue  # named anchor / sidebar category label, not a control
                if href in ("", "#") or href.lower().startswith("javascript:"):
                    problems.append(f"{page}: dummy link href={href!r}")
                elif href.startswith("#") and href[1:] not in c.ids:
                    problems.append(f"{page}: broken anchor {href}")
                elif ("://" not in href and not href.startswith("mailto:")
                      and (href.endswith(".html") or ".html#" in href)):
                    target = href.split("#")[0].lstrip("./")
                    if target and not (ROOT / target).exists():
                        problems.append(f"{page}: missing target {href}")
            for btn in c.buttons:
                if btn.get("disabled") is not None and not (btn.get("aria-label") or btn.get("title")):
                    problems.append(f"{page}: unexplained disabled button")
            for form in c.forms:
                action = (form.get("action") or "").strip()
                if action == "#" or action.lower().startswith("javascript:"):
                    problems.append(f"{page}: dummy form action {action!r}")
        self.assertEqual(problems, [])

    def test_router_lab_never_blank(self):
        html = (ROOT / "examples/react-router-v7-streaming/index.html").read_text(encoding="utf-8")
        self.assertIn("lab-fallback", html)
        self.assertIn("npm start", html)
        self.assertNotIn('<main id="root" aria-label="React Router version 7 promise lesson"></main>', html)


if __name__ == "__main__":
    unittest.main()
