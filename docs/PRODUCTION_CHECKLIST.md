# Production Checklist — Training Library

Goal: every course 100% complete, production-ready, and verified. Progress is
counted per course against the definition below — never by page size, heading
count, or build status alone.

**Current state (19 Dec 2026): 34 of 34 courses individually reviewed and
deployed; 0 pending individual review. All 34 courses are live.**

## Definition of 100% for one course

The boxes below are the definition each course is counted against; per-course
status is in the table further down (all 34 reviewed and live). Manual gates
(screen-reader, real-device, 200% zoom, Lighthouse) are listed in
`docs/FINAL_AUDIT.md` and are not claimed as done.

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
      Full Lighthouse scoring in CI is still not added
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


## Develop verification — 19 Dec 2026

The responsive review is complete on develop at e78278ddc442fce962348d1567709a090655b997; CI run #284 passed. The browser matrix and remaining manual gates are in docs/VISUAL_QA.md. These changes are not yet deployed: no promotion to main was performed in this task. Full production sign-off remains pending Lighthouse, actual 200% browser zoom, screen-reader speech, physical device checks, and cross-browser confirmation.


## Develop verification — 19 Dec 2026

The responsive review is verified on develop at e1da78637ca7b4726e9e10bd4790908dc9acdadd; CI run #286 passed on Ubuntu, Windows, Chromium, Firefox, and WebKit. Exact browser coverage and remaining manual launch gates are in docs/VISUAL_QA.md. These changes have not been promoted to main, so the deployed Pages site still serves the previous main version. Full production sign-off remains pending pixel-diff visual review, Lighthouse, actual 200% browser zoom, screen-reader speech, and physical-device checks.

## Evidence update — 19 Dec 2026 (evening)

Pixel screenshot review (120 captures, 40 routes x desktop/tablet/mobile)
and local Lighthouse reports are recorded in `docs/VISUAL_QA.md`,
`docs/PERFORMANCE.md` and `docs/visual-qa/`. Fixes from that evidence:
site favicon on every route, sidebar section titles no longer href-less
anchors, accessible names matching visible control text, darker pager
Next button, reserved catalog space and cacheable catalog fetch on the
home page. Remaining gates are manual/external only: physical iOS/Android,
screen-reader speech, actual 200% browser zoom, live PageSpeed on
unthrottled hardware, and promotion of this batch to `main`.
