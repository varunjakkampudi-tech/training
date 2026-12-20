# Production Checklist — Training Library

Goal: every course 100% complete, production-ready, and verified. Progress is
counted per course against the definition below — never by page size, heading
count, or build status alone.

**Current state (20 Dec 2026): 34 of 34 listed courses have an individual
syllabus/reference review and are live on `main`. Verified release snapshot:
`main` `4a87212` with CI run #374 and Pages deployment #422 successful, and
`develop` `d064565` with CI run #373 successful (all five jobs: Ubuntu,
Windows, Chromium, Firefox, WebKit). Later commits supersede those SHAs —
documentation refreshes plus the ledger timeout fix (`a010f5b`, SQLite connect timeout 1.0s to 5.0s in
`examples/python_incident_ledger.py` so overlapping ledger workers can
serialise), since promoted to `main`; read the branch heads and Actions page for the
current exact-head status.
Automated depth-audit evidence passes for all 34 courses and 200 recorded
checkpoint outcomes (docs/DEPTH_AUDIT_EVIDENCE.md,
examples/check_depth_audit.py); that structural pass does not prove every
explanation, example, or answer is correct. Manual physical-device,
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
Lighthouse runs synthetically in CI; physical-device, actual 200% browser zoom
and screen-reader speech checks remain manual gates. See `docs/VISUAL_QA.md`
and `docs/PERFORMANCE.md` for the latest evidence.

- [x] Topic and subtopic syllabus cross-verified against Udemy and Coursera
      public syllabi, W3Schools, JavaTpoint, and YouTube walkthroughs
      (references only, nothing copied), plus the project topic list
- [x] Every topic explained simple-first, then advanced, with common
      mistakes and best practices
- [x] Correctness confirmed against official documentation for the version
      taught, with version notes where behaviour changed
- [x] Runnable examples/code for core topics, executed with recorded results
- [x] Step-by-step debugging section: symptom → hypothesis → evidence → fix
- [x] Diagrams/flowcharts for material flows, each with a text equivalent
- [x] At least one real-world project/capstone with acceptance checks
- [x] Interview Q&A: conceptual, scenario, and senior-level trade-off
      questions with model answers
- [x] Exercises with expected results and a revision/checkpoint section
- [x] Course reader UI matches the shared reference design; verified on
      mobile (320/390px) and desktop, keyboard accessible, no page-wide
      horizontal overflow
- [x] Catalog, curriculum, learner-evidence, syllabus-audit, practice and
      interview indexes updated together; validator passes
- [x] Deployed: synced from `develop` to `main` and verified live

## Repository / app quality

- [x] Premium README with full course catalog and honest progress
- [x] MIT LICENSE, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, CHANGELOG
- [x] Unwanted/unsafe files removed (public admin page with a printed
      default password and token-paste flow; unreferenced raw notes file)
- [x] Catalog validator green: 34 routes, 34 listed, 2,105 guide links
      (re-verified 18 Dec 2026)
- [x] CI on `develop`/`main` pushes as well as pull requests (enabled via
      GitHub web UI 17 Dec 2026; see `docs/FINAL_AUDIT.md`)
- [x] Accessibility/page-weight budget gate (`examples/check_a11y_budget.py`:
      lang, title, viewport, image alt, single h1, duplicate ids, empty
      links/buttons, 1 MB per-page budget; 39/39 pages pass, 18 Dec 2026).
      Lighthouse CI covers five mobile hub routes plus desktop home; it is not a per-route score for all courses
- [x] Stale remote branches cleaned up (322 deleted 17 Dec 2026; exactly
      `main` + `develop` remain)
- [x] Sitemap (`sitemap.xml`, 39 URLs) and `robots.txt` added 18 Dec 2026
- [x] Social preview image for the live site (`social-preview.svg` wired
      into Open Graph/Twitter meta with structured data, 18 Dec 2026;
      Theme A navy/teal selected and applied to all screens)
- [x] Final independent audit (18 Dec 2026, evening): 7 originally reviewed
      courses re-verified plus spot-checks, all links, wording, meta and this
      checklist; defects found were fixed the same day (per-course
      canonical/Open Graph/Twitter meta on all 39 pages, revision checklists
      added to Git/Backend/DSA/AI/Agentic, AI capstone framing, stale
      learner-facing wording removed). Live pages on real mobile/desktop
      remain a manual gate below, not claimed here.

## Course status

| Course | Category | Visibility | Review status |
| --- | --- | --- | --- |
| DSA and Testing | Algorithms and Testing | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Next.js | Frontend | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| JavaScript | Frontend | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| TypeScript | Frontend | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| React | Frontend | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Material UI | Frontend | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| MongoDB | Backend | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Node.js | Backend | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Express.js | Backend | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| FastAPI | Backend | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| REST API | Web & APIs | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| SEO | Web & APIs | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Accessibility | Web & APIs | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Cross-Browser | Web & APIs | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| AWS | Cloud & DevOps | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Linux Administration | Cloud & DevOps | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Docker | Cloud & DevOps | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Frontend System Design | System Design & Data Infrastructure | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Backend System Design | System Design & Data Infrastructure | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Redis | System Design & Data Infrastructure | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Apache Kafka | System Design & Data Infrastructure | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Multi-tenant SaaS Design | System Design & Data Infrastructure | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Web Platform Foundations (HTML & CSS) | Hands-on Workshops and Cloud Operations | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| CI/CD and Infrastructure as Code | Hands-on Workshops and Cloud Operations | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Kubernetes and Orchestration | Hands-on Workshops and Cloud Operations | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Observability and Site Reliability Engineering | Hands-on Workshops and Cloud Operations | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| GCP Cloud Logging, Monitoring and Incident Debugging | Hands-on Workshops and Cloud Operations | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Application Security and Privacy | Hands-on Workshops and Cloud Operations | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Git and Collaborative Engineering | Hands-on Workshops and Cloud Operations | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| SQL and PostgreSQL | Hands-on Workshops and Cloud Operations | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Python Backend Foundations | Hands-on Workshops and Cloud Operations | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| AWS DevOps Study Track | Hands-on Workshops and Cloud Operations | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| AI Foundations and Engineering | AI Engineering | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |
| Agentic AI with LangChain and LangGraph | AI Engineering | Live | Reviewed 17 Dec 2026 (re-verify at final audit) |

## Working rules

- Work directly on `develop`; no other branches.
- Complete one course at a time; report after each; deploy it to `main`.
- Only verified changes are synced to `main`.
- If an external syllabus source is blocked, record it and use the
  maintainer's subscribed-platform screenshots instead of guessing.



## Release evidence — 20 Dec 2026

- Verified release snapshot: `main` `4a87212`; Pages deployment #422
  succeeded.
- CI run #374 for `main` `4a87212` and run #373 for `develop` `d064565`
  passed all five jobs: Ubuntu, Windows, Chromium, Firefox, and WebKit.
- `develop` differs from deployed `main` only by the seven
  develop-only reference/QA images documented above; course/app files match.
- Screenshot, Lighthouse, depth-audit, and copy-scan evidence is recorded in
  `docs/VISUAL_QA.md`, `docs/PERFORMANCE.md`,
  `docs/DEPTH_AUDIT_EVIDENCE.md`, and `docs/visual-qa/manifest.json`.
  Automated evidence is representative/structural, not a human pixel review
  of every screenshot or independent fact-check of every lesson.
- Remaining gates are manual only: physical iOS/Android, screen-reader
  speech/usability, and actual 200% browser zoom. Live PageSpeed field data
  is also not captured.
