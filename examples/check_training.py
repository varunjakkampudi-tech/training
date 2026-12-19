"""Verify catalog URLs and internal links; run from any directory with Python 3."""
from collections import Counter
from html.parser import HTMLParser
import json
from pathlib import Path
from urllib.parse import unquote, urlsplit
from urllib.request import urlopen
import re
import sys

from build_syllabus_index import VERIFIED_LINK_LABELS, document as syllabus_document
from build_practice_index import document
from build_interview_index import document as interview_document


ROOT = Path(__file__).resolve().parents[1]
REVISED = (
    "accessibility", "aws", "backend-system-design", "crossbrowser", "docker", "expressjs", "fastapi", "frontend-system-design", "javascript", "linux", "materialui", "mongodb", "multitenant-saas", "nodejs", "react", "redis", "restapi", "seo",
    "aws-devops-track", "git-team-workflows", "postgresql-booking",
    "python-backend-foundations", "web-platform-foundations",
    "cicd-infrastructure", "kubernetes-orchestration", "observability-sre", "gcp-observability",
    "application-security-privacy", "dsa-testing", "typescript", "kafka", "nextjs", "ai-engineering",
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


def check_evidence(courses, path=ROOT / "LEARNER-EVIDENCE.md"):
    rows = []
    problems = []
    problems.extend(check_embedded_catalog(catalog))
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.startswith("| ") or line.startswith(("| Course ID ", "| --- ")):
            continue
        fields = [value.strip() for value in line.split("|")[1:-1]]
        if len(fields) != 5 or not all(fields):
            problems.append(f"invalid or incomplete learner evidence row: {line}")
            continue
        slug, scope, reproduction, _, _ = fields
        rows.append((slug, scope))
        links = re.findall(r"\]\((\./[^)]+)\)", reproduction)
        if scope in {"Local", "Shared"} and not links:
            problems.append(f"{slug}: reproducible evidence needs an owner link")
        # Hidden inventory rows permit plain words, not addresses or link markup.
        if scope == "Hidden" and any(re.fullmatch(r"[\w (),-]+", field) is None for field in fields):
            problems.append(f"{slug}: hidden evidence row must use plain text without links or URLs")
        for href in links:
            url = urlsplit(href)
            target = (ROOT / unquote(url.path)).resolve()
            if not target.is_relative_to(ROOT) or not target.is_file():
                problems.append(f"{slug}: missing evidence link {href}")
            elif url.fragment and target.suffix == ".html" and not Document(target).ids[unquote(url.fragment)]:
                problems.append(f"{slug}: missing evidence fragment {href}")
    if [slug for slug, _ in rows] != [course["id"] for course in courses]:
        problems.append("learner evidence rows must match catalog IDs in order")
    visibility = {course["id"]: course["live"] for course in courses}
    for slug, scope in rows:
        listed = visibility.get(slug)
        if scope not in {"Local", "Shared", "Gap", "Hidden"} or (listed is not None and listed == (scope == "Hidden")):
            problems.append(f"{slug}: learner evidence scope does not match catalog visibility")
    return problems


def check_curriculum(courses, path=ROOT / "CURRICULUM.md", evidence=ROOT / "LEARNER-EVIDENCE.md"):
    """Keep the coverage map aligned without treating a local lab as full mastery."""
    heading = "## Course coverage by catalog order"
    headings = path.read_text(encoding="utf-8").splitlines()
    if headings.count(heading) != 1:
        return ["curriculum must contain exactly one course coverage section"]
    problems = []
    rows = []
    content = headings[headings.index(heading) + 1:]
    for line in content:
        if line.startswith("## "):
            break
        if not line.startswith("| ") or line.startswith(("| Course ID ", "| --- ")):
            continue
        fields = [field.strip() for field in line.strip("|").split("|")]
        if len(fields) != 5 or not all(fields):
            problems.append(f"invalid or incomplete curriculum row: {line}")
            continue
        slug, _, _, level, _ = fields
        rows.append((slug, level))
        if level not in {"Local", "Shared", "Gap", "Hidden"}:
            problems.append(f"{slug}: invalid curriculum evidence level {level}")
        if level == "Hidden" and any(re.fullmatch(r"[\w (),-]+", field) is None for field in fields):
            problems.append(f"{slug}: hidden curriculum row must be plain text without links or URLs")

    if [slug for slug, _ in rows] != [course["id"] for course in courses]:
        problems.append("curriculum rows must match catalog IDs in order")
    catalog_visibility = {course["id"]: course["live"] for course in courses}
    for slug, level in rows:
        if slug in catalog_visibility and catalog_visibility[slug] == (level == "Hidden"):
            problems.append(f"{slug}: curriculum evidence level does not match catalog visibility")

    evidence_levels = {}
    for line in evidence.read_text(encoding="utf-8").splitlines():
        fields = [field.strip() for field in line.split("|")[1:-1]]
        if len(fields) == 5 and fields[0] in catalog_visibility:
            evidence_levels[fields[0]] = fields[1]
    for slug, level in rows:
        if slug in catalog_visibility and evidence_levels.get(slug) != level:
            problems.append(f"{slug}: curriculum evidence level disagrees with the learner checklist")
    return problems


def check_syllabus(courses, path=ROOT / "SYLLABUS-DEPTH-AUDIT.md"):
    """Verify the public syllabus map's structure and anchors, not teaching mastery."""
    heading = "## Public course progression and next exits"
    headings = path.read_text(encoding="utf-8").splitlines()
    if headings.count(heading) != 1:
        return ["syllabus must contain exactly one public progression section"]
    problems = []
    listed = {course["id"]: course["href"] for course in courses if course["live"]}
    rows = []
    link = re.compile(r"\[([^]]+)\]\(([^()\s]+)\)")
    for line in headings[headings.index(heading) + 1:]:
        if line.startswith("## "):
            break
        if not line.startswith("| ") or line.startswith(("| Public guide ", "| --- ")):
            continue
        cells = [part.strip() for part in line.strip("|").split("|")]
        guide = link.fullmatch(cells[0]) if cells else None
        if len(cells) != 7 or not all(cells) or not guide:
            problems.append(f"invalid or incomplete syllabus row: {line}")
            continue
        slug, href = guide.groups()
        rows.append(slug)
        if slug not in listed or href != listed[slug]:
            problems.append(f"{slug}: syllabus guide must be the public catalog path")
            continue
        practice = link.fullmatch(cells[4])
        practice_url = urlsplit(practice[2]) if practice else None
        if (practice_url is None or practice_url.scheme or practice_url.netloc
                or practice_url.query or practice_url.path != href or not practice_url.fragment):
            problems.append(f"{slug}: current exercise must be on its public guide")
        elif Document(ROOT / unquote(href)).ids[unquote(practice_url.fragment)] != 1:
            problems.append(f"{slug}: missing or duplicated current exercise anchor")
        source = link.fullmatch(cells[6])
        try:
            origin = urlsplit(source[2]) if source else None
        except ValueError:
            origin = None
        if not origin or origin.scheme != "https" or not origin.hostname or origin.username or origin.password:
            problems.append(f"{slug}: primary reference must be an HTTPS reference link")
    if rows != list(listed):
        problems.append("syllabus rows must match the listed catalog IDs in order")
    return problems


def check_embedded_catalog(catalog, path=ROOT / "index.html"):
    """Keep the first-paint catalog payload synchronized with courses.json."""
    page = path.read_text(encoding="utf-8")
    match = re.search(r'<script type="application/json" id="course-data">(.*?)</script>', page, re.S)
    if not match:
        return ["index.html: missing embedded course data for first-paint rendering"]
    try:
        embedded = json.loads(match.group(1))
    except json.JSONDecodeError as error:
        return [f"index.html: embedded course data is invalid JSON: {error}"]
    if embedded != catalog:
        return ["index.html: embedded course data is stale; regenerate it from courses.json"]
    return []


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
    for filename in [*(f"{slug}.html" for slug in REVISED), "index.html", "learning-path.html", "practice.html", "interview-practice.html", "syllabus-audit.html"]:
        path = ROOT / filename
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
    problems.extend(check_evidence(courses))
    problems.extend(check_curriculum(courses))
    problems.extend(check_syllabus(courses))
    try:
        syllabus = (ROOT / "SYLLABUS-DEPTH-AUDIT.md").read_text(encoding="utf-8")
        syllabus_checkpoints = json.loads((ROOT / "syllabus-checkpoints.json").read_text(encoding="utf-8"))
        rendered_syllabus = syllabus_document(catalog, syllabus, syllabus_checkpoints)
        for slug, rows in syllabus_checkpoints.items():
            for _, _, status, anchor, _, _ in rows:
                if status in VERIFIED_LINK_LABELS and Document(ROOT / f"{slug}.html").ids[anchor] != 1:
                    problems.append(f"{slug}: missing or duplicated verified checkpoint anchor {anchor}")
        if (ROOT / "syllabus-audit.html").read_text(encoding="utf-8") != rendered_syllabus:
            problems.append("syllabus index is stale; run python -B examples/build_syllabus_index.py")
    except (ValueError, OSError) as error:
        problems.append(f"syllabus index could not be checked: {error}")
    try:
        expected_practice = document(catalog, (ROOT / "LEARNER-EVIDENCE.md").read_text(encoding="utf-8"))
        if (ROOT / "practice.html").read_text(encoding="utf-8") != expected_practice:
            problems.append("practice.html is stale; run python -B examples/build_practice_index.py")
    except (ValueError, OSError) as error:
        problems.append(f"practice index could not be checked: {error}")
    try:
        prompts = json.loads((ROOT / "interview-prompts.json").read_text(encoding="utf-8"))
        if (ROOT / "interview-practice.html").read_text(encoding="utf-8") != interview_document(catalog, prompts):
            problems.append("interview-practice.html is stale; run python -B examples/build_interview_index.py")
    except (ValueError, OSError) as error:
        problems.append(f"interview index could not be checked: {error}")
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 1
    print(f"PASS: {len(courses)} catalog routes ({sum(row['live'] for row in courses)} listed); {checked} revised-guide links.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1] if len(sys.argv) > 1 else None))
