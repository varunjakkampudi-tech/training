# Contributing

Thanks for helping improve the Training Library. This project aims to be a
complete, verified, scratch-to-senior learning library, so accuracy matters
more than volume.

## Branch rule

Maintainers work directly on the **`develop`** branch and do not create
feature branches. External contributors should open a pull request from a
fork targeting `develop`. Verified changes are synced to `main`, which
GitHub Pages publishes.

## What "100% complete" means for a course

A course is complete only when every item in
[`docs/PRODUCTION_CHECKLIST.md`](docs/PRODUCTION_CHECKLIST.md) is checked for
that course: full topic/subtopic syllabus cross-verified against external
syllabi and official docs, simple-to-advanced explanations, runnable
examples, step-by-step debugging, diagrams/flowcharts, a real-world project,
interview Q&A, and mobile + desktop verification. Automated layout checks
do not replace device-emulation, actual browser-zoom, or screen-reader
speech checks; record those separately. A large page, a heading
list, or a passing build alone is not completion.

## Syllabus verification

Follow [`docs/SYLLABUS_VERIFICATION.md`](docs/SYLLABUS_VERIFICATION.md).
Compare topic coverage against Udemy/Coursera public syllabi, W3Schools,
JavaTpoint, and YouTube walkthroughs as references only — never copy their
material. Confirm correctness against the official documentation for the
version taught.

## Before committing

```bash
python -B examples/check_training.py
python -B examples/check_a11y_budget.py
python -B examples/check_copy.py
python -B examples/check_depth_audit.py
python -B -m unittest discover -s examples -p "test_*.py"
```

All must pass. Browser, screenshot, and Lighthouse checks run in CI. If you change `courses.json`, `LEARNER-EVIDENCE.md`,
`interview-prompts.json`, or the syllabus audit, regenerate the indexes:

```bash
python -B examples/build_practice_index.py
python -B examples/build_syllabus_index.py
python -B examples/build_interview_index.py
```

## Content rules

- Original writing and original examples only; synthetic data only.
- No personal names in course copy, placeholders, or examples; use generic
  placeholders. Published docs state current evidence and limits without
  narrating internal process.
- Use US spelling consistently (for example, "behavior" and "organized").
- No credentials, tokens, personal data, or employer-confidential material.
- State what an exercise does **not** prove (local vs hosted, automated vs
  manual assistive-technology checks).
- Keep pages readable without JavaScript where practical, keyboard
  accessible, and free of page-wide horizontal overflow at 320px.
