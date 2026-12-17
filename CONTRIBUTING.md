# Contributing

Thanks for helping improve the Training Library. This project aims to be a
complete, verified, scratch-to-senior learning library, so accuracy matters
more than volume.

## Branch rule

All work happens directly on the **`develop`** branch. Do not create feature
branches. When a course (or a verified batch) is complete on `develop`, it is
synced to `main`, which GitHub Pages publishes.

## What "100% complete" means for a course

A course is complete only when every item in
[`docs/PRODUCTION_CHECKLIST.md`](docs/PRODUCTION_CHECKLIST.md) is checked for
that course: full topic/subtopic syllabus cross-verified against external
syllabi and official docs, simple-to-advanced explanations, runnable
examples, step-by-step debugging, diagrams/flowcharts, a real-world project,
interview Q&A, and mobile + desktop verification. A large page, a heading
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
python -B -m unittest discover -s examples -p "test_*.py"
```

Both must pass. If you change `courses.json`, `LEARNER-EVIDENCE.md`,
`interview-prompts.json`, or the syllabus audit, regenerate the indexes:

```bash
python -B examples/build_practice_index.py
python -B examples/build_syllabus_index.py
python -B examples/build_interview_index.py
```

## Content rules

- Original writing and original examples only; synthetic data only.
- No credentials, tokens, personal data, or employer-confidential material.
- State what an exercise does **not** prove (local vs hosted, automated vs
  manual assistive-technology checks).
- Keep pages readable without JavaScript where practical, keyboard
  accessible, and free of page-wide horizontal overflow at 320px.
