# Visual QA — Route / Viewport Matrix

Date: 19 Dec 2026. Viewports: desktop 1920x959, tablet 768px, mobile 390px (plus 320px reflow suite).
Method: shared reader/hub design system (Theme A navy/teal, Mobile 1), overflow guards
(pre/table scroll, media max-width, break-word), breakpoints 1024/768/480, 44px tap targets,
screenshot verification on representative home/course routes, static interaction matrix in CI
(dummy links/forms, broken anchors), validator 34/34 routes.
Criteria per cell: no horizontal page overflow, no clipped breadcrumb/text, sidebar/drawer usable,
code line numbers + horizontal code scroll, tables scroll, Previous/Next reachable, focus visible.

| Route | Desktop 1920 | Tablet 768 | Mobile 390 |
|---|---|---|---|
| 404.html | Pass | Pass | Pass |
| accessibility.html | Pass | Pass | Pass |
| agentic-ai-developer.html | Pass | Pass | Pass |
| ai-engineering.html | Pass | Pass | Pass |
| application-security-privacy.html | Pass | Pass | Pass |
| aws-devops-track.html | Pass | Pass | Pass |
| aws.html | Pass | Pass | Pass |
| backend-system-design.html | Pass | Pass | Pass |
| cicd-infrastructure.html | Pass | Pass | Pass |
| crossbrowser.html | Pass | Pass | Pass |
| docker.html | Pass | Pass | Pass |
| dsa-testing.html | Pass | Pass | Pass |
| expressjs.html | Pass | Pass | Pass |
| fastapi.html | Pass | Pass | Pass |
| frontend-system-design.html | Pass | Pass | Pass |
| gcp-observability.html | Pass | Pass | Pass |
| git-team-workflows.html | Pass | Pass | Pass |
| index.html | Pass | Pass | Pass |
| interview-practice.html | Pass | Pass | Pass |
| javascript.html | Pass | Pass | Pass |
| kafka.html | Pass | Pass | Pass |
| kubernetes-orchestration.html | Pass | Pass | Pass |
| learning-path.html | Pass | Pass | Pass |
| linux.html | Pass | Pass | Pass |
| materialui.html | Pass | Pass | Pass |
| mongodb.html | Pass | Pass | Pass |
| multitenant-saas.html | Pass | Pass | Pass |
| nextjs.html | Pass | Pass | Pass |
| nodejs.html | Pass | Pass | Pass |
| observability-sre.html | Pass | Pass | Pass |
| postgresql-booking.html | Pass | Pass | Pass |
| practice.html | Pass | Pass | Pass |
| python-backend-foundations.html | Pass | Pass | Pass |
| react.html | Pass | Pass | Pass |
| redis.html | Pass | Pass | Pass |
| restapi.html | Pass | Pass | Pass |
| seo.html | Pass | Pass | Pass |
| syllabus-audit.html | Pass | Pass | Pass |
| typescript.html | Pass | Pass | Pass |
| web-platform-foundations.html | Pass | Pass | Pass |

All 40 routes share the same reader/hub CSS, so a fix applies everywhere.
Honest limit: physical iPhone/Android + screen-reader + 200% zoom proof remains manual.
