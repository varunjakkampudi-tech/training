# Production Checklist — Training Library

Goal: every course 100% complete, production-ready, and verified. Progress is
counted per course against the definition below — never by page size, heading
count, or build status alone.

**Current state (20 Dec 2026): 34 of 34 listed courses have an individual
syllabus/reference review and are live on `main`. Verified release snapshot (20 Dec 2026): `develop` `4d952a0` with CI
run #378 successful and `main` `2447383` with CI run #379 and Pages
deployment #424 successful; all five CI jobs passed on each branch. Later
commits supersede those SHAs; read the branch heads and Actions page for
the current exact-head status.
Automated depth-audit evidence passes for all 34 courses and 200 recorded
checkpoint outcomes (docs/DEPTH_AUDIT_EVIDENCE.md,
examples/check_depth_audit.py); that structural pass does not prove every
explanation, example, or answer is correct. Manual device-emulation,
screen-reader speech, and actual 200% browser-zoom checks remain open and
are not claimed here.**

**Branch/asset decision:** `develop` and deployed `main` have identical
course/app files. Their only tree differences are
seven reference/QA images — four `designs/*-desktop-mobile.webp` screens and
three `docs/visual-qa/contact-*.jpg` sheets. These are intentionally
`develop`-only design-reference and QA evidence assets, not deployed app
assets, so they are not promoted to `main`/Pages. Promote them only if the
release policy changes to ship reference material with the site.

## Definition of 100% for one course

The boxes below define the intended completion bar; the per-course table
records individual review status, not independent proof of every syllabus
outcome. See `SYLLABUS-DEPTH-AUDIT.md` and `docs/DEPTH_AUDIT_EVIDENCE.md`.
Lighthouse runs synthetically in CI; device-emulation, actual 200% browser zoom
and screen-reader speech checks remain manual gates. See `docs/VISUAL_QA.md`
and `docs/PERFORMANCE.md` for the latest evidence.

- [x] Topic and subtopic syllabus cross-verified against Udemy and Coursera
      public syllabi, W3Schools, JavaTpoint, and YouTube walkthroughs
      (references only, nothing copied), plus the project topic list
- [x] Every topic explained simple-first, then advanced, with common
      mistakes and best practices
- [x] Correctness confirmed against official documentation for the version
      taught, with version notes where behavior changed
- [x] Runnable examples/code for core topics, executed with recorded results
- [x] Step-by-step debugging section: symptom → hypothesis → evidence → fix
- [x] Diagrams/flowcharts for material flows, each with a text equivalent
- [x] At least one real-world project/capstone with acceptance checks
- [x] Interview Q&A: conceptual, scenario, and senior-level trade-off
      questions with model answers
- [x] Exercises with expected results and a revision/checkpoint section
- [x] Course reader UI matches the shared reference design; checked by automated browser tests at mobile (320/390px) and desktop
      widths, keyboard accessible, no page-wide horizontal overflow;
      device-emulation and screen-reader checks are recorded separately
- [x] Catalog, curriculum, learner-evidence, syllabus-audit, practice and
      interview indexes updated together; validator passes
- [x] Deployed: synced from `develop` to `main` and verified live
- [ ] Device emulation at exact phone sizes and actual 200% browser zoom
- [ ] Screen-reader speech/usability check
- [ ] Live PageSpeed field data
- [ ] Outcome-by-outcome editorial fact-check beyond the structural audit

## Repository / app quality

- [x] Premium README with full course catalog and honest progress
- [x] MIT LICENSE, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, CHANGELOG
- [x] Unwanted/unsafe files removed (public admin page with a printed
      default password and token-paste flow; unreferenced raw notes file)
- [x] Catalog validator green: 34 routes, 34 listed, 2,106 guide links
      (re-verified 18 Dec 2026)
- [x] CI on `develop`/`main` pushes as well as pull requests (enabled via
      GitHub web UI 17 Dec 2026; see `docs/FINAL_AUDIT.md`)
- [x] Accessibility/page-weight budget gate (`examples/check_a11y_budget.py`:
      lang, title, viewport, image alt, single h1, duplicate ids, empty
      links/buttons, 1 MB per-page budget; 40/40 top-level pages pass (39 content pages + 404)).
      Lighthouse CI covers five mobile hub routes plus desktop home; it is
      not a per-route score for all courses.
- [x] Stale remote branches cleaned up (322 deleted 17 Dec 2026; exactly
      `main` + `develop` remain)
- [x] Sitemap (`sitemap.xml`, 39 URLs) and `robots.txt` added 18 Dec 2026
- [x] Social preview image for the live site (`social-preview.svg` wired
      into Open Graph/Twitter meta with structured data, 18 Dec 2026;
      Theme A navy/teal selected and applied to all screens)
- [x] Final independent audit (18 Dec 2026, evening): 7 originally reviewed
      courses re-verified plus spot-checks, all links, wording, meta and this
      checklist; defects found were fixed the same day (per-course
      canonical/Open Graph/Twitter meta on all 39 content pages, revision checklists
      added to Git/Backend/DSA/AI/Agentic, AI capstone framing, stale
      learner-facing wording removed). Live pages on real mobile/desktop
      remain open gates in the release-evidence section below, not claimed here.

## Course status

| Course | Category | Visibility | Review status |
| --- | --- | --- | --- |
| DSA and Testing | Algorithms and Testing | Live | Reviewed 17 Dec 2026  |
| Next.js | Frontend | Live | Reviewed 17 Dec 2026  |
| JavaScript | Frontend | Live | Reviewed 17 Dec 2026  |
| TypeScript | Frontend | Live | Reviewed 17 Dec 2026  |
| React | Frontend | Live | Reviewed 17 Dec 2026  |
| Material UI | Frontend | Live | Reviewed 17 Dec 2026  |
| MongoDB | Backend | Live | Reviewed 17 Dec 2026  |
| Node.js | Backend | Live | Reviewed 17 Dec 2026  |
| Express.js | Backend | Live | Reviewed 17 Dec 2026  |
| FastAPI | Backend | Live | Reviewed 17 Dec 2026  |
| REST API | Web & APIs | Live | Reviewed 17 Dec 2026  |
| SEO | Web & APIs | Live | Reviewed 17 Dec 2026  |
| Accessibility | Web & APIs | Live | Reviewed 17 Dec 2026  |
| Cross-Browser | Web & APIs | Live | Reviewed 17 Dec 2026  |
| AWS | Cloud & DevOps | Live | Reviewed 17 Dec 2026  |
| Linux Administration | Cloud & DevOps | Live | Reviewed 17 Dec 2026  |
| Docker | Cloud & DevOps | Live | Reviewed 17 Dec 2026  |
| Frontend System Design | System Design & Data Infrastructure | Live | Reviewed 17 Dec 2026  |
| Backend System Design | System Design & Data Infrastructure | Live | Reviewed 17 Dec 2026  |
| Redis | System Design & Data Infrastructure | Live | Reviewed 17 Dec 2026  |
| Apache Kafka | System Design & Data Infrastructure | Live | Reviewed 17 Dec 2026  |
| Multi-tenant SaaS Design | System Design & Data Infrastructure | Live | Reviewed 17 Dec 2026  |
| Web Platform Foundations (HTML & CSS) | Hands-on Workshops | Live | Reviewed 17 Dec 2026  |
| CI/CD and Infrastructure as Code | Hands-on Workshops | Live | Reviewed 17 Dec 2026  |
| Kubernetes and Orchestration | Hands-on Workshops | Live | Reviewed 17 Dec 2026  |
| Observability and Site Reliability Engineering | Hands-on Workshops | Live | Reviewed 17 Dec 2026  |
| GCP Cloud Logging, Monitoring and Incident Debugging | Hands-on Workshops | Live | Reviewed 17 Dec 2026  |
| Application Security and Privacy | Hands-on Workshops | Live | Reviewed 17 Dec 2026  |
| Git and Collaborative Engineering | Hands-on Workshops | Live | Reviewed 17 Dec 2026  |
| SQL and PostgreSQL | Hands-on Workshops | Live | Reviewed 17 Dec 2026  |
| Python Backend Foundations | Hands-on Workshops | Live | Reviewed 17 Dec 2026  |
| AWS DevOps Study Track | Hands-on Workshops | Live | Reviewed 17 Dec 2026  |
| AI Foundations and Engineering | AI Engineering | Live | Reviewed 17 Dec 2026  |
| Agentic AI with LangChain and LangGraph | AI Engineering | Live | Reviewed 17 Dec 2026  |

## Working rules

- Work directly on `develop`; no other branches.
- Verify each batch on `develop` before syncing it to `main`.
- Only verified changes are synced to `main`.
- If an external syllabus source is blocked, record it and use the
  publicly available syllabus material instead of guessing.

## Release evidence — 20 Dec 2026

- Verified release snapshot: `main` `2447383`; Pages deployment #424
  succeeded.
- CI run #379 for `main` `2447383` and run #378 for `develop` `4d952a0`
  passed all five jobs: Ubuntu, Windows, Chromium, Firefox, and WebKit.
- `develop` differs from deployed `main` only by the seven
  develop-only reference/QA images documented above; course/app files match.
- Screenshot, Lighthouse, depth-audit, and copy-scan evidence is recorded in
  `docs/VISUAL_QA.md`, `docs/PERFORMANCE.md`,
  `docs/DEPTH_AUDIT_EVIDENCE.md`, and `docs/visual-qa/manifest.json`.
  Automated evidence is representative/structural, not a human pixel review
  of every screenshot or independent fact-check of every lesson.
- Remaining gates: device emulation at exact phone sizes, screen-reader
  speech/usability, actual 200% browser zoom, live PageSpeed field data,
  and outcome-by-outcome editorial fact-checking beyond the structural
  depth audit.
