"""Verify catalog URLs and internal links; run from any directory with Python 3."""
from collections import Counter
from html.parser import HTMLParser
import json
from pathlib import Path
from urllib.parse import unquote, urlsplit
from urllib.request import urlopen
import sys


ROOT = Path(__file__).resolve().parents[1]
REVISED = (
    "accessibility", "aws", "backend-system-design", "crossbrowser", "docker", "expressjs", "fastapi", "frontend-system-design", "javascript", "linux", "mongodb", "multitenant-saas", "nodejs", "react", "redis", "restapi", "seo",
    "aws-devops-track", "git-team-workflows", "postgresql-booking",
    "python-backend-foundations", "web-platform-foundations",
    "cicd-infrastructure", "kubernetes-orchestration", "observability-sre",
    "application-security-privacy", "dsa-testing", "typescript",
)


class Document(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids = Counter()
        self.hrefs = []
        self.feed(path.read_text(encoding="utf-8-sig"))

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id"):
            self.ids[attrs["id"]] += 1
        if tag == "a" and attrs.get("href"):
            self.hrefs.append(attrs["href"])


def main(base_url=None):
    catalog = json.loads((ROOT / "courses.json").read_text(encoding="utf-8-sig"))
    courses = [course for section in catalog["sections"] for course in section["courses"]]
    identifiers = [row["id"] for row in courses]
    problems = []
    if len(identifiers) != len(set(identifiers)):
        problems.append("duplicate catalog IDs")
    for row in courses:
        href = urlsplit(row["href"])
        target = (ROOT / unquote(href.path)).resolve()
        if href.scheme or href.netloc or not target.is_relative_to(ROOT) or not target.is_file():
            problems.append(f"invalid catalog path: {row['href']}")
        elif base_url:
            with urlopen(base_url.rstrip("/") + "/" + target.relative_to(ROOT).as_posix(), timeout=10) as response:
                if response.status != 200:
                    problems.append(f"HTTP {response.status}: {row['href']}")
    checked = 0
    for slug in REVISED:
        path = ROOT / f"{slug}.html"
        doc = Document(path)
        problems.extend(f"{path.name}: duplicate #{key}" for key, value in doc.ids.items() if value > 1)
        for href in doc.hrefs:
            url = urlsplit(href)
            if url.scheme or url.netloc or not (url.path or url.fragment):
                continue
            target = (path.parent / unquote(url.path)).resolve() if url.path else path
            if target.is_dir():
                target /= "index.html"
            checked += 1
            if not target.is_relative_to(ROOT) or not target.is_file():
                problems.append(f"{path.name}: missing {href}")
            elif url.fragment and target.suffix == ".html" and not Document(target).ids[unquote(url.fragment)]:
                problems.append(f"{path.name}: missing fragment {href}")
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 1
    print(f"PASS: {len(courses)} catalog routes ({sum(row['live'] for row in courses)} listed); {checked} revised-guide links.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1] if len(sys.argv) > 1 else None))
