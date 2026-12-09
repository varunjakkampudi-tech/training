"""Render a no-JavaScript learner syllabus index from its checked Markdown source."""
from html import escape
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]
START = "## Public course progression and next exits"
LINK = re.compile(r"\[([^]]+)\]\(([^()\s]+)\)")


def html_link(markdown):
    parts = LINK.fullmatch(markdown)
    if not parts:
        raise ValueError(f"Invalid syllabus link: {markdown}")
    title, address = parts.groups()
    if not address.startswith(("./", "https://")):
        raise ValueError(f"Unsafe syllabus link: {address}")
    return f'<a href="{escape(address, quote=True)}">{escape(title)}</a>'


def document(catalog, text):
    titles = {course["id"]: course["title"] for group in catalog["sections"]
              for course in group["courses"] if course["live"]}
    cards = []
    _, heading, remaining = text.partition(START)
    if not heading:
        raise ValueError("Missing public syllabus section")
    section = remaining.split("\n## ", 1)[0]
    for line in section.splitlines():
        if not line.startswith("| ["):
            continue
        guide, first, build, pro, practice, gap, source = (
            cell.strip() for cell in line.strip("|").split("|")
        )
        guide_link = LINK.fullmatch(guide)
        if not guide_link or guide_link[1] not in titles:
            raise ValueError(f"Unknown public syllabus guide: {guide}")
        slug, address = guide_link.groups()
        label = titles[slug]
        title_link = f'<a href="{escape(address, quote=True)}">{escape(label)}</a>'
        items = ((label, escape(value)) for label, value in (
            ("Foundation", first), ("Build and troubleshoot", build),
            ("Professional target", pro), ("Next closure to verify", gap),
        ))
        terms = "".join(f"<div><dt>{label}</dt><dd>{value}</dd></div>" for label, value in items)
        cards.append(
            '<li><article data-course="' + escape(slug, quote=True) + '"><h2>' + title_link + '</h2><dl>' + terms + '</dl><p>' +
            html_link(practice) + ' · Primary reference: ' + html_link(source) + '</p></article></li>'
        )
    if not cards:
        raise ValueError("No public syllabus rows")
    body = "\n".join(cards)
    return f"""<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Course syllabi and next gaps</title>
<style>
body{{max-width:74rem;margin:auto;padding:1rem;font:1rem/1.6 system-ui,sans-serif;color:#162a3a;background:#f4f8fb}}
a{{color:#075787;text-underline-offset:.15em}}
a:focus-visible{{outline:3px solid #10749b;outline-offset:3px}}
nav{{display:flex;flex-wrap:wrap;gap:.5rem 1.25rem}}
ol{{margin:0;padding:0;list-style:none;display:grid;gap:1rem}}
article{{min-width:0;overflow-wrap:anywhere;background:white;border:1px solid #b6cad7;border-radius:.7rem;padding:1rem}}
h2{{margin:0;font-size:1.25rem}}dl{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:1rem}}
dt{{font-weight:700}}dd{{margin:0}} article p{{margin-bottom:0}}
</style>
<nav aria-label="Study resources">
<a href="./index.html">All courses</a>
<a href="./learning-path.html">Learning path</a>
<a href="./practice.html">Runnable exercises</a>
<a href="./SYLLABUS-DEPTH-AUDIT.md">Audit notes and review batches</a>
</nav>
<main>
<h1>Scratch-to-professional course syllabi</h1>
<p>{len(cards)} public courses. Each card shows planned outcomes, a current representative exercise, and one next closure. Target topics are not completion claims. Manual, real-device and hosted verification remain separate.</p>
<ol aria-label="Public course syllabi" role="list">
{body}
</ol>
</main>
</html>
"""


if __name__ == "__main__":
    source = (ROOT / "SYLLABUS-DEPTH-AUDIT.md").read_text(encoding="utf-8")
    catalog = json.loads((ROOT / "courses.json").read_text(encoding="utf-8-sig"))
    (ROOT / "syllabus-audit.html").write_text(document(catalog,source), encoding="utf-8", newline="\n")
