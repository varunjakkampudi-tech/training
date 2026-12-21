"""Render a no-JavaScript learner syllabus index from its checked Markdown source."""
from collections import Counter
from html import escape
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]
START = "## Public course progression and next exits"
LINK = re.compile(r"\[([^]]+)\]\(([^()\s]+)\)")


def inline(value):
    parts, pos = [], 0
    for match in LINK.finditer(value):
        parts.append(escape(value[pos:match.start()]))
        parts.append(html_link(match.group(0)))
        pos = match.end()
    parts.append(escape(value[pos:]))
    return "".join(parts)


def html_link(markdown):
    parts = LINK.fullmatch(markdown)
    if not parts:
        raise ValueError(f"Invalid syllabus link: {markdown}")
    title, address = parts.groups()
    if not address.startswith(("./", "https://")):
        raise ValueError(f"Unsafe syllabus link: {address}")
    return f'<a href="{escape(address, quote=True)}">{escape(title)}</a>'


STAGES = {"foundation": "Foundation", "build": "Build", "professional": "Professional"}
STATES = {"documented": "Documented; not separately verified",
          "verified-local": "Local result recorded",
          "verified-hosted": "Hosted result recorded", "open": "Open",
          "environment-gated": "Needs a separate environment"}
VERIFIED_LINK_LABELS = {"verified-local": "Local exercise", "verified-hosted": "Hosted exercise"}
ANCHOR = re.compile(r"[a-z][a-z0-9-]*")


def checkpoint_groups(catalog, checkpoints):
    listed = {row["id"]: row["href"] for group in catalog["sections"]
              for row in group["courses"] if row["live"]}
    if not isinstance(checkpoints, dict) or not checkpoints or not checkpoints.keys() <= listed.keys():
        raise ValueError("Checkpoint courses must be listed public courses")
    result = {}
    for slug, rows in checkpoints.items():
        if not isinstance(rows, list) or not rows:
            raise ValueError(f"{slug}: expected nonempty checkpoint list")
        by_stage = {stage: [] for stage in STAGES}
        names = set()
        for row in rows:
            if not isinstance(row, list) or len(row) != 6:
                raise ValueError(f"{slug}: checkpoint must provide stage, subtopic, evidence status, anchor, scope and reproduction")
            stage, title, status, anchor, note, reproduce = row
            if not all(isinstance(value, str) and value.strip()
                       for value in (stage, title, status, note)):
                raise ValueError(f"{slug}: missing checkpoint detail")
            if stage not in STAGES or status not in STATES or title.casefold() in names:
                raise ValueError(f"{slug}: invalid stage/status or duplicate checkpoint")
            names.add(title.casefold())
            evidence = ""
            if status in VERIFIED_LINK_LABELS:
                if not isinstance(anchor, str) or not ANCHOR.fullmatch(anchor):
                    raise ValueError(f"{slug}: verification requires a same-guide anchor")
                if not isinstance(reproduce, str) or not reproduce.strip():
                    raise ValueError(f"{slug}: verified result requires a reproduction recipe")
                label = VERIFIED_LINK_LABELS[status]
                address = html_link(f"[{label}]({listed[slug]}#{anchor})")
                evidence = f" {address} <span>Reproduce (see exercise setup): <code>{escape(reproduce)}</code></span>"
            elif anchor is not None or reproduce is not None:
                raise ValueError(f"{slug}: only a verified result can have an anchor and reproduction recipe")
            by_stage[stage].append(
                f'<li data-state="{status}"><strong>{escape(title)}</strong> '
                f'<span>{escape(STATES[status])}.</span> {escape(note)}{evidence}</li>'
            )
        if any(not records for records in by_stage.values()):
            raise ValueError(f"{slug}: checkpoint audit must cover all three stages")
        result[slug] = ("<details><summary>Subtopic evidence</summary>" +
                        "".join(f"<h3>{label}</h3><ul>{''.join(by_stage[stage])}</ul>"
                                for stage, label in STAGES.items()) + "</details>")
    return result


def document(catalog, text, checkpoints):
    audits = checkpoint_groups(catalog, checkpoints)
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
        items = ((label, inline(value)) for label, value in (
            ("Foundation", first), ("Build and troubleshoot", build),
            ("Professional target", pro), ("Next closure to verify", gap),
        ))
        terms = "".join(f"<div><dt>{label}</dt><dd>{value}</dd></div>" for label, value in items)
        cards.append(
            '<li><article data-course="' + escape(slug, quote=True) + '"><h2>' + title_link + '</h2><dl>' + terms + '</dl><p>' +
            html_link(practice) + ' · Primary reference: ' + html_link(source) + '</p>' +
            audits.get(slug, '<p>No subtopic audit recorded yet.</p>') + '</article></li>'
        )
    if not cards:
        raise ValueError("No public syllabus rows")
    body = "\n".join(cards)
    counts = Counter(row[2] for rows in checkpoints.values() for row in rows)
    total = sum(counts.values())
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<script>document.documentElement.classList.add('app-shell')</script>
<meta name="description" content="Course syllabi, checkpoints, and evidence limits across the Tech Learning Library.">
<title>Course syllabi | Tech Learning Library</title>
<link rel="icon" type="image/svg+xml" href="./favicon.svg">
<link rel="canonical" href="https://varunjakkampudi-tech.github.io/training/syllabus-audit.html" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Tech Learning Library" />
<meta property="og:title" content="Course syllabi | Tech Learning Library" />
<meta property="og:description" content="Course syllabi, checkpoints, and evidence limits across the Tech Learning Library." />
<meta property="og:url" content="https://varunjakkampudi-tech.github.io/training/syllabus-audit.html" />
<meta property="og:image" content="https://varunjakkampudi-tech.github.io/training/social-preview.svg" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="Course syllabi | Tech Learning Library" />
<meta name="twitter:description" content="Course syllabi, checkpoints, and evidence limits across the Tech Learning Library." />
<meta name="twitter:image" content="https://varunjakkampudi-tech.github.io/training/social-preview.svg" />
<style>
body{{box-sizing:border-box;width:100%;max-width:none;margin:0;padding:1rem;font:1rem/1.6 system-ui,sans-serif;color:#162a3a;background:#f4f8fb;overflow-wrap:anywhere}}
a{{color:#075787;text-underline-offset:.15em}}
a:focus-visible{{outline:3px solid #10749b;outline-offset:3px}}
nav{{display:flex;flex-wrap:wrap;gap:.5rem 1.25rem}}
ol{{box-sizing:border-box;width:100%;min-width:0;margin:0;padding:0;list-style:none;display:grid;grid-template-columns:minmax(0,1fr);gap:1rem}}ol>li{{min-width:0}}
article{{box-sizing:border-box;width:100%;min-width:0;overflow-wrap:anywhere;background:white;border:1px solid #b6cad7;border-radius:.7rem;padding:1rem}}
h2{{margin:0;font-size:1.25rem}}dl{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:1rem}}
dt{{font-weight:700}}dd{{margin:0}} article p{{margin-bottom:0}}
details{{margin-top:.75rem}}summary{{cursor:pointer;font-weight:700}}summary:focus-visible{{outline:3px solid #10749b;outline-offset:3px}}
details h3{{margin:.6rem 0 .25rem;font-size:1rem}}details ul{{padding-inline-start:1.25rem}}
</style>
<link rel="stylesheet" href="./theme-a.css">
<link rel="stylesheet" href="./ui-standard.css?v=13" />
</head>
<body>
<nav aria-label="Study resources">
<a href="./index.html">All courses</a>
<a href="./learning-path.html">Learning path</a>
<a href="./practice.html">Runnable exercises</a>
<a href="./SYLLABUS-DEPTH-AUDIT.md">Audit notes and review batches</a>
</nav>
<main>
<h1>Scratch-to-professional course syllabi</h1>
<p>{len(cards)} public courses. Each card shows planned outcomes, a current representative exercise, and one next closure. Target topics are not completion claims. {len(audits)} courses include a first subtopic evidence pass. A local or hosted result covers only its stated exercise. The index checks the evidence links and recipe, not whether each exercise was rerun for this release; documented, open and environment-gated checkpoints are not passes. No course is signed off.</p>
<p><strong>{total} named checkpoints</strong>: {counts["verified-local"]} verified locally, {counts["verified-hosted"]} verified in a hosted environment, {counts["environment-gated"]} requiring a separate environment.</p>
<ol aria-label="Public course syllabi" role="list">
{body}
</ol>
</main>
<script defer src="./ui-standard.js?v=13"></script>
</body>
</html>
"""


if __name__ == "__main__":
    source = (ROOT / "SYLLABUS-DEPTH-AUDIT.md").read_text(encoding="utf-8")
    catalog = json.loads((ROOT / "courses.json").read_text(encoding="utf-8-sig"))
    checkpoints = json.loads((ROOT / "syllabus-checkpoints.json").read_text(encoding="utf-8"))
    (ROOT / "syllabus-audit.html").write_text(document(catalog, source, checkpoints), encoding="utf-8", newline="\n")
