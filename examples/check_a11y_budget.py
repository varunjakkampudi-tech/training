#!/usr/bin/env python3
"""Dependency-free accessibility and page-weight budget gate.

Checks every top-level HTML page for the basics that must never regress:
document language, title, viewport meta, image alt text, exactly one <h1>,
no duplicate element ids, no empty links/buttons, and a per-page size
budget. This complements (does not replace) real-device and screen-reader
checks, which remain manual gates.
"""

from __future__ import annotations

import collections
import re
import sys
from pathlib import Path

MAX_PAGE_BYTES = 1_000_000  # per-page budget; largest course page is ~872 KB


def check_page(name: str, text: str, size: int) -> list[str]:
    issues: list[str] = []
    if not re.search(r"<html[^>]+lang=", text):
        issues.append("missing lang attribute on <html>")
    if not re.search(r"<title>[^<]+</title>", text):
        issues.append("missing or empty <title>")
    if 'name="viewport"' not in text:
        issues.append("missing viewport meta")
    for img in re.findall(r"<img\b[^>]*>", text):
        if "alt=" not in img:
            issues.append(f"image without alt: {img[:80]}")
    h1_count = len(re.findall(r"<h1\b", text))
    if h1_count != 1:
        issues.append(f"expected exactly one <h1>, found {h1_count}")
    ids = re.findall(r'\bid="([^"]+)"', text)
    duplicates = [item for item, count in collections.Counter(ids).items() if count > 1]
    if duplicates:
        issues.append(f"duplicate element ids: {', '.join(sorted(duplicates)[:5])}")
    empty = len(re.findall(r"<a\b[^>]*>\s*</a>", text)) + len(
        re.findall(r"<button\b[^>]*>\s*</button>", text)
    )
    if empty:
        issues.append(f"{empty} empty link/button element(s) with no accessible name")
    if size > MAX_PAGE_BYTES:
        issues.append(f"page size {size} bytes exceeds budget {MAX_PAGE_BYTES}")
    return [f"{name}: {issue}" for issue in issues]


def main(root: Path | None = None) -> int:
    base = root or Path(__file__).resolve().parent.parent
    pages = sorted(base.glob("*.html"))
    if not pages:
        print("FAIL: no HTML pages found")
        return 1
    problems: list[str] = []
    for page in pages:
        text = page.read_text(encoding="utf-8", errors="replace")
        problems.extend(check_page(page.name, text, page.stat().st_size))
    if problems:
        print("FAIL: accessibility/budget gate")
        for problem in problems:
            print(f" - {problem}")
        return 1
    print(
        f"PASS: {len(pages)} pages meet accessibility basics "
        f"and the {MAX_PAGE_BYTES}-byte page budget."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
