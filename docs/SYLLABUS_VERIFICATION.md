# Syllabus Verification Method

Every course must cover its complete syllabus — all topics and subtopics,
beginner to senior — with nothing important missing. This document defines
how that coverage is verified, course by course.

## Sources, in order

1. **Project topic list and existing course** — what is already taught and
   what the maintainer explicitly wants covered.
2. **Udemy and Coursera public syllabi** — compare section/topic structure
   of widely used courses to spot missing topics and the basics-to-advanced
   progression. Public curriculum outlines only.
3. **W3Schools and JavaTpoint** — check simple explanations, example styles,
   and topic granularity learners expect.
4. **YouTube walkthroughs** — practical demonstrations and common learner
   questions. If access is blocked, record it; the maintainer can supply
   screenshots from subscribed platforms.
5. **Official documentation** — the correctness authority for the version
   taught (for example MDN, react.dev, TypeScript Handbook, Node.js docs,
   PostgreSQL manual, AWS docs, LangGraph docs). Where sources disagree,
   official docs and runnable evidence win.

External sources are **references for coverage only**. Never copy their
text, code, diagrams, or images. All explanations and examples in this
repository are original.

## Per-course verification record

For each course, record in the normal contribution process / checklist update:

| Check | Evidence required |
| --- | --- |
| Topic list built | Union of topics/subtopics from all sources above, deduplicated |
| Gaps found | Topics present externally but missing or shallow in the course |
| Gaps closed | New/expanded sections, with anchors |
| Examples run | Commands executed and observed results, not just code shown |
| Debugging | At least one symptom-to-fix walkthrough per major area |
| Diagrams | Flow/architecture diagrams with text equivalents |
| Project | Capstone with acceptance checks |
| Interview | Conceptual + scenario + senior trade-off Q&A |
| UI | Mobile (320/390px) and desktop screenshots/checks, keyboard pass |
| Deployment | Synced `develop` → `main`, live page verified |

## Honesty rules

- A heading, link, badge, or large file is not evidence of coverage.
- Local/synthetic exercise results must not be described as hosted or
  production proof.
- If a source could not be checked (blocked, paywalled, unavailable), say
  so in the record instead of marking it reviewed.
- Percentages are reported only as reviewed courses out of 34, with the
  remaining courses named.
