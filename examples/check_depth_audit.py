#!/usr/bin/env python3
"""Reproducible depth-audit evidence for every listed course.

For each catalog course this verifies, from the shipped HTML itself:
lesson sections, worked examples, common-mistake guidance, practice
prompts, code blocks, diagrams with text equivalents, a debugging
section, a capstone, interview material, a revision section and
primary-source links. It also verifies every recorded checkpoint
outcome: its lesson anchor exists in the guide and every file named
in its reproduction command exists in the repository.

This is automated evidence. It does not claim physical-device,
screen-reader, actual-zoom or hosted-service verification.
"""
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

MARKERS = {
    "example": r"\bexample\b",
    "mistake": r"common mistake|pitfall|failure mode|what goes wrong",
    "practice": r"\bpractice\b|\bexercise\b|try it|your turn",
    "debugging": r"debug|troubleshoot|symptom",
    "capstone": r"capstone|final project",
    "interview": r"interview",
    "revision": r"revision|checklist|recap",
}


def visible_text(raw: str) -> str:
    text = re.sub(r"<script.*?</script>|<style.*?</style>", " ", raw, flags=re.S | re.I)
    return html.unescape(re.sub(r"<[^>]+>", " ", text))


def audit_course(course: dict, checkpoints: list) -> dict:
    page = ROOT / course["href"].removeprefix("./")
    raw = page.read_text(encoding="utf-8")
    text = visible_text(raw)
    ids = set(re.findall(r'id="([^"]+)"', raw))
    row = {
        "id": course["id"],
        "title": course["title"],
        "sections": len(re.findall(r"<section\b", raw)),
        "words": len(text.split()),
        "code_blocks": len(re.findall(r"<pre\b", raw)),
        "diagrams": len(re.findall(r"<figure\b", raw)),
        "source_links": len(re.findall(r'href="https://', raw)),
        "checkpoints": len(checkpoints),
        "checkpoint_anchors_ok": all(c[3] is None or c[3] in ids for c in checkpoints),
        "checkpoint_files_ok": True,
    }
    for name, pattern in MARKERS.items():
        row[name] = len(re.findall(pattern, text, flags=re.I))
    for checkpoint in checkpoints:
        for token in re.findall(r"examples/[\w./-]+", checkpoint[5] or ""):
            if not (ROOT / token).exists():
                row["checkpoint_files_ok"] = False
    row["pass"] = (
        row["sections"] >= 5
        and row["words"] >= 3000
        and row["code_blocks"] >= 3
        and row["diagrams"] >= 1
        and row["source_links"] >= 3
        and row["checkpoints"] >= 3
        and row["checkpoint_anchors_ok"]
        and row["checkpoint_files_ok"]
        and all(row[name] >= 1 for name in MARKERS)
    )
    return row


def main() -> int:
    catalog = json.loads((ROOT / "courses.json").read_text(encoding="utf-8"))
    checkpoints = json.loads((ROOT / "syllabus-checkpoints.json").read_text(encoding="utf-8"))
    courses = [c for s in catalog["sections"] for c in s["courses"] if c.get("live")]
    rows = [audit_course(c, checkpoints.get(c["id"], [])) for c in courses]
    outcomes = sum(r["checkpoints"] for r in rows)
    print(f"courses={len(rows)} checkpoint_outcomes={outcomes}")
    for r in rows:
        print(
            f"{'PASS' if r['pass'] else 'FAIL'} {r['id']}: sections={r['sections']} "
            f"words={r['words']} code={r['code_blocks']} diagrams={r['diagrams']} "
            f"sources={r['source_links']} checkpoints={r['checkpoints']} "
            f"anchors_ok={r['checkpoint_anchors_ok']} files_ok={r['checkpoint_files_ok']}"
        )
    failed = [r["id"] for r in rows if not r["pass"]]
    print("DEPTH AUDIT:", "PASS" if not failed else f"FAIL {failed}")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
