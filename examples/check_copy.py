#!/usr/bin/env python3
"""Learner-copy scan: terminology, grammar patterns and placeholders.

Visible text only (scripts, styles and code blocks excluded).
This is a scripted proofread aid, not a human editorial sign-off.
"""
import html
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RULES = [
    (r"\bJavascript\b", "use JavaScript"),
    (r"\bTypescript\b", "use TypeScript"),
    (r"\bNodeJS\b", "use Node.js"),
    (r"\bGithub\b", "use GitHub"),
    (r"\ba (hour|honest|error|event|object|instance|environment|example)\b", "a/an"),
    (r"\ban (user|unit|unique|university|one|once)\b", "an/a"),
    (r"\b(teh|recieve|seperate|occured|goverment|enviroment|browseable)\b", "spelling"),
    (r"\blorem ipsum\b|coming soon", "placeholder"),
]


def main() -> int:
    findings = []
    pages = sorted(ROOT.glob("*.html"))
    for page in pages:
        raw = page.read_text(encoding="utf-8")
        text = re.sub(
            r"<script.*?</script>|<style.*?</style>|<code.*?</code>|<pre.*?</pre>",
            " ", raw, flags=re.S | re.I,
        )
        text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text)))
        for pattern, label in RULES:
            for match in re.finditer(pattern, text):
                findings.append(f"{page.name}: {label}: ...{text[max(0, match.start()-40):match.end()+40]}...")
    print(f"pages={len(pages)} findings={len(findings)}")
    for finding in findings:
        print(finding)
    print("COPY SCAN:", "PASS" if not findings else "FAIL")
    return 0 if not findings else 1


if __name__ == "__main__":
    sys.exit(main())
