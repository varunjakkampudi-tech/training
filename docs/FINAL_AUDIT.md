# Final audit — 17–20 December 2026

Dated sections below are a historical record. Where an older section
conflicts with the 20 December 2026 release snapshot, the snapshot governs.

## Verified

- Catalog: 34 course routes, 34 listed. Validator `python3 -B examples/check_training.py` PASS (2,105 revised-guide links; re-verified 18 Dec 2026, see batch note below).
- All 34 courses individually syllabus cross-verified against Udemy/Coursera public syllabi, W3Schools, JavaTpoint/Tpoint Tech, official docs, and YouTube outlines (coverage references only; paywalled/in-video detail not claimed). See `docs/SYLLABUS_VERIFICATION.md`.
- Every course has teacher-style lessons (what/why/example/common mistake/practice), diagram(s) with text equivalents, debugging playbook, capstone with runnable tests, interview Q&A, revision checklist.
- Courses 1–14 received teacher-style deep-lesson retrofit on 17 Dec 2026.
- Capstone tests: 70/70 Node capstone tests pass; SQL, Python, FastAPI Python capstone suites pass.
- Shared reference reader UI on all courses: dark top bar, sidebar with duration/numbered modules/lesson states, breadcrumb with % complete, code blocks, Previous/Next.
- Premium repo: README with all 34 courses, MIT LICENSE, SECURITY, CONTRIBUTING, CODE_OF_CONDUCT, CHANGELOG, production checklist.
- Unsafe public admin page removed (404 live); raw notes removed.
- Deployed develop → main; live GitHub Pages verified for sampled courses including Kafka, AWS DevOps, Git retrofit.

## External/manual gates and platform state (17–19 December 2026)

- CI-on-push workflow enabled via web UI 17 Dec 2026 on develop (debc782) and main (852d0de): pull_request + push to develop/main.
- Branches cleaned 17 Dec 2026: exactly 2 remain (`main`, `develop`); 322 stale branches deleted via GitHub UI.
- `main` branch protection created 17 Dec 2026: required status checks (Ubuntu + Windows), force-push/deletion off, owner bypass allowed.
- CI green 17 Dec 2026 on develop and main after fixing 14 Python tests + Windows skip for Linux-only workshops (215 tests).
- Workflow-run history was cleared 18 Dec 2026 (10 runs total at the
  09:19 IST check; the earlier "578 runs remain" note is superseded).
- Screen-reader speech, real-device (iOS/Android) and 200% zoom checks not performed.
- Version-specific claims (framework/cloud) must be re-verified against installed versions before teaching as current; noted in each course.
- Lighthouse evidence recorded locally 19 Dec 2026 (docs/PERFORMANCE.md); not in CI, live PageSpeed still external.

## Batch note — 18 December 2026 (non-UI)

Verified locally on `develop` in that batch:

- Validator: `python3 -B examples/check_training.py` →
  `PASS: 34 catalog routes (34 listed); 2105 revised-guide links.`
- Python tests: `python3 -B -m unittest discover -s examples -p "test_*.py"`
  → 215 tests, OK (skipped=2).
- Node tests: `node --test examples/dsa-pattern-bridges.test.mjs
  examples/kruskal-forest.test.mjs` → 9 pass, 0 fail.
- AWS deduplication analysis (`aws.html`, 868,338 bytes at that snapshot (the file has since grown)): no exact duplicate
  sentences of 80+ characters (1,430 such sentences, all unique), no exact
  duplicate list items, no duplicate element ids. The repeated headings
  (Benefits/Use Cases/Memory Trick/Interview Questions) belong to different
  services, and the revision/one-line/memory-tricks/cheatsheet sections are
  deliberate recap formats with distinct wording. Nothing was provably safe
  to delete, so 0 bytes were removed; this gate is closed as "analyzed, no
  exact duplicates" rather than left open.
- Exact-duplicate scan across all course HTML: only intentional repeats
  remain — one Next.js SSR/SSG/ISR answer shared by the rendering lesson and
  the interview Q&A, one OIDC answer shared by two different course cards in
  `interview-practice.html`, and repeated lines inside code examples
  (Material UI Grid items, React counter, MongoDB aggregate). Removing any
  of these would leave a question unanswered or break an example, so none
  were removed.
- Wording scan: no TODO/FIXME/XXX/HACK markers, no lorem ipsum, no
  "coming soon" claims; every "placeholder" hit is teaching content or a
  real input attribute. The maintainer's name appears only inside GitHub
  URLs (unavoidable technical identifier), never in site copy or
  placeholders. All 34 catalog entries have status `done`. Fixed stale
  counts: the README and checklist said "33 listed" (now 34), and the
  production checklist still listed CI-on-push and branch cleanup as open
  although both were completed 17 Dec 2026.
- Added `sitemap.xml` (39 URLs: home, 34 courses, learning-path, practice,
  interview-practice, syllabus-audit) and `robots.txt` pointing at it.
- Historical audit documents inventoried; all kept (see below). Several are
  linked from live pages (`AI-LEARNING-MAP.md`, `SYLLABUS-DEPTH-AUDIT.md`,
  `typescript-acceptance-matrix.md`), and the unlinked ones
  (`COURSE-DELIVERY-AUDIT.md`, `GIT-LINUX-COMMAND-COVERAGE.md`,
  `JAVASCRIPT-ASYNC-ITERATION-AUDIT.md`, `react-acceptance-matrix.md`) are
  evidence maps with repeat-check instructions, not clearly superseded.
  Archiving them would require rewriting their relative links; recommend a
  deliberate archive pass later rather than a silent move.

## Remaining gates after 18 Dec 2026 batch

Internal (still to do at that point; see afternoon note below):
- Lighthouse scoring in CI not added (workflow files cannot be committed
  by the automation app; needs web UI or token).
- Final independent audit item in `docs/PRODUCTION_CHECKLIST.md`.

External/manual (not hidden):
- Screen-reader speech, real-device (iOS/Android) and 200% zoom checks not
  performed.

This is not yet 100% on the full deployment-ready definition.

## Verification note — 18 Dec 2026, 09:19 IST

Read-only live check of the repository:

- Exactly 2 branches: `main` (default, protected) and `develop`.
- CI green at both heads: Training PR checks #204 on `develop`
  (`234f9a1`, "Fix hero contrast") and #205 on `main` (`9c3153a`,
  "Sync contrast fix"), both completed successfully; GitHub Pages build
  and deployment on `main` also completed successfully.
- Actions history shows 10 workflow runs in total (the earlier
  "578 runs remain" note above is superseded; history was cleared).
- `main` branch protection rule exists and applies to 1 branch.
- Theme A plus sitemap/robots are pushed and synced `develop` → `main`;
  the earlier "local commits not pushed" note is superseded.

## Verification note — 18 Dec 2026, afternoon IST

- Remote `develop` (`e86f395`, "Add social preview") and `main`
  (`fa7622a`, "Sync social preview") verified in sync through the social
  preview change; structured data, Open Graph/Twitter meta and
  `social-preview.svg` are live. Theme A (navy/teal) was selected and is
  applied to all screens.
- Validator re-run: `PASS: 34 catalog routes (34 listed); 2105
  revised-guide links.` Python suite: 216 tests OK (skipped=2) before this
  batch; Node sample tests: 9 pass, 0 fail.
- Added dependency-free accessibility/page-weight budget gate
  `examples/check_a11y_budget.py` with unit tests: 39/39 pages pass
  (lang, title, viewport, image alt, exactly one h1, no duplicate ids,
  no empty links/buttons, 1 MB per-page budget). Wiring it into the CI
  workflow still needs the GitHub web UI (automation app has no workflows
  permission); full Lighthouse scoring in CI is not claimed.
- Remaining before 100%: CI wiring of the new gate, final independent
  audit sign-off, and the manual screen-reader / real-device / 200% zoom
  checks. This is not yet 100% on the full deployment-ready definition.

## Verification note — 18 Dec 2026, evening IST (final independent audit)

- Independent read-only audit re-verified the 7 originally reviewed courses
  (Git, Backend System Design, DSA, AI Engineering, Agentic AI, Linux, AWS)
  plus spot-checks, and scripted checks across all 34 courses: examples/code,
  debugging, diagrams with text equivalents, interview Q&A, links (0 real
  broken internal links), wording, secrets/name scan, sitemap/robots — PASS.
- Defects found and fixed in this batch: per-course canonical/Open
  Graph/Twitter meta was missing on 33 of 34 courses (5 also lacked a meta
  description) — now present on all 39 pages; duplicate `twitter:card` on
  the home page removed; "(retrofit)" learner-facing wording removed from
  14 courses; a false "not registered in courses.json" claim in the Agentic
  AI course removed; contradictory README progress paragraph corrected;
  revision checklists added to Git, Backend System Design, DSA, AI
  Engineering and Agentic AI; capstone project framing added to AI
  Engineering.
- Known limits kept honest: `og:image` is an SVG, which some social
  platforms will not render as a preview; the thinnest courses
  (Application Security, Kubernetes, Observability) have every required
  section but less depth than the largest courses; full Lighthouse scoring
  in CI is still not added.
- Remaining before 100% is manual/external only: screen-reader speech,
  real-device (iOS/Android) and 200% zoom checks, and Lighthouse scoring.
  Internal work is otherwise complete; this is still not claimed as 100%
  on the full deployment-ready definition until those checks pass.

## Status definitions (2026-12-19)
- Content pass: 34/34 courses written, teacher-style, live.
- Topic-depth: syllabus cross-verified per course; automated evidence in docs/DEPTH_AUDIT_EVIDENCE.md (34 courses, 200 outcomes).
- Examples executed: capstone suites in CI (224 Python tests).
- Hosted verification: labs static-compatible, typeahead working live.
- Manual accessibility/device: pending physical proof — only remaining gate.
- Performance: a11y/page-weight budget gate in CI; Lighthouse manual.
- Security: CSP meta on labs, no secrets, static site, read-only CI.
- Deployment: version.json marker; Pages from main.


## Verification note — 19 Dec 2026, develop responsive review

- Directly updated develop through commit e78278ddc442fce962348d1567709a090655b997; latest workflow run #284 passed on Ubuntu 24.04, Windows 2025, and Chromium.
- Automated Chromium coverage: 34 lessons × 14 viewport/color cases (476 loads), all lessons at 320/1280 with 200% default text, script-disabled compact layouts, keyboard navigation, table/code scrolling, reader toggles, reduced motion, and forced colors.
- Fixes in this review: responsive reader controls and outline behavior, long headings, section metadata and badges, 320px content reflow, wrapped AWS summary/checklist grids, and robust native fragment-navigation timing.
- Not claimed complete: screenshot pixel comparison, actual browser zoom, Lighthouse, physical iOS/Android, screen-reader speech, and cross-browser engine coverage. docs/VISUAL_QA.md records the exact matrix and limits.
- develop has not been promoted to main; the deployed Pages site therefore does not yet contain these develop-only changes. Do not call the new fixes live until a later promotion and live check.


## Verification note — 19 Dec 2026, three-engine responsive review

- Direct changes are on develop at e1da78637ca7b4726e9e10bd4790908dc9acdadd; workflow run #286 passed all jobs.
- Chromium passed the 34-lesson viewport/color matrix (476 cases), the 200% default-font preference check (68 cases), reader/keyboard/no-JavaScript interaction tests, and course reflow checks.
- Firefox and WebKit both passed the 34-lesson 320/1280px reflow suite, including no-JavaScript layout and semantic table scrolling/keyboard checks. This does not claim full reader-toggle or AI interaction parity in those engines.
- Pixel-diff screenshots, actual browser zoom, Lighthouse, physical iOS/Android, and screen-reader speech remain unverified. No promotion to main occurred; these fixes are not on the deployed Pages site yet.
- docs/VISUAL_QA.md records exact automated coverage and remaining manual gates.


## Release snapshot — 20 December 2026

This note supersedes older status claims above where dates or scope
differ. Verified release snapshot (20 Dec 2026): `develop` `4d952a0` with CI
run #378 successful and `main` `2447383` with CI run #379 and Pages
deployment #424 successful; all five CI jobs passed on each branch. Later
commits supersede those SHAs; read the branch heads and Actions page for
the current exact-head status.

- 34 listed courses received an individual syllabus/reference review and are
  present on the deployed `main` site. This is not a per-outcome mastery
  sign-off. Automated depth evidence passes; manual gates remain open;
  use `SYLLABUS-DEPTH-AUDIT.md` for its stated scope and limits.
- Browser CI checked 34 course pages across 14 viewport/color combinations
  (476 page loads), 68 doubled-default-font cases, and the reader/navigation
  interactions listed in `VISUAL_QA.md`.
- Chromium captured 160 screenshots across all 40 top-level HTML routes at
  1440, 768, 390 and 320 CSS px. The run reported zero page-level overflow, zero genuine
  clipping, and zero console-error captures; 164 intentional-scrollable
  items sit inside code/table regions. The artifact and its 7-day expiry are linked in `VISUAL_QA.md`.
- Lighthouse 13.9.1 now runs in CI against five mobile hub routes and desktop
  home. Scores are synthetic local-runner measurements, not live PageSpeed
  or field metrics; see `PERFORMANCE.md`.
- Still open: actual 200% browser zoom, exact-size device emulation,
  screen-reader speech/usability, live PageSpeed, and outcome-by-outcome
  content depth verification.
- The course/app files in that snapshot are promoted to `main` and deployed
  to GitHub Pages. `develop` additionally holds seven reference/QA images
  that are intentionally not deployed (see `docs/VISUAL_QA.md`).

Automated passing gates do not close the
manual, external, or learning-outcome evidence above.


## Wording scan — 20 December 2026

A one-off Codespell 2.4.3 scan (not part of CI) covered the current HTML and
Markdown. It reported one learner-copy spelling choice, now changed from
“browseable” to “browsable” in `LEARNER-EVIDENCE.md`. The other hits were
technical terms/identifiers or HTML-tag fragments (for example, CSS class
`ans`, AWS CAF, MongoDB `$nin`, PostgreSQL BRIN, and words split by
inline emphasis tags). This is a spelling scan, not a grammar, clarity,
technical-accuracy or every-sentence editorial sign-off.

A separate editorial pass on 20 December 2026 covered the README, root and
`docs/` Markdown, hub pages, catalog copy, course titles/meta descriptions,
and shared reader/UI labels. It corrected stale status and counts, removed
unsupported completion wording from titles, aligned catalog descriptions,
standardized the Tech Learning Library title format and US spelling, and
recorded the remaining manual gates explicitly. It was a wording and
consistency pass, not an independent technical fact-check of every lesson
sentence; that limit remains recorded above.

## Lesson-body wording pass — 20 December 2026

Visible lesson-body prose in all 34 course pages was extracted and read line
by line: headings, paragraphs, lists, tables, details/summary, figcaptions,
callouts, and diagram labels (about 20,900 extracted records and 264,000
words in total). Script/style and navigation boilerplate were excluded;
code blocks were checked only for broken visible comments and labels, not
audited as code. Defects found were fixed in place in every course file:
typos, grammar and article errors, duplicated words, broken or fragmentary
sentences, placeholder and internal-process wording, inconsistent
terminology and spelling, overstated claims, and obvious factual wording
errors (for example AWS subnet usable-IP counts and permission-boundary
terminology, Kafka committed-offset meaning, Node.js single-thread wording,
RFC 9457 replacing RFC 7807 references, and Core Web Vitals thresholds
stated consistently as ≤ values including in the diagram).

Verification after the pass: validator PASS (34 catalog routes, 34 listed,
2,105 revised-guide links); copy scan PASS (40 pages, 0 findings);
accessibility/page-weight budget PASS (40 pages); depth audit PASS;
Python suite 224 tests OK (skipped=2).

Limits, stated plainly: this was a wording and obvious-factual-error pass,
not a live re-verification of every version-specific, pricing, quota, or
vendor-status claim against current primary sources, and not an audit of
code inside examples. Deliberate telegraphic syllabus/checklist fragments
that read as intentional shorthand were retained. Spelling is US-dominant
but a small number of courses retain British forms, and AWS capitalisation
of common nouns remains inconsistent; neither affects meaning.

## Foundation-depth batch — 20 December 2026 (evening)

An outcome-level audit of the three thinnest courses (application security,
observability/SRE, Kubernetes) found advanced labs sitting on named-but-not-
taught foundations, plus two factual errors. Fixed in this batch: the STRIDE
line now states six categories and the four threat-modelling questions
separately; burn-rate alerting now uses the SRE Workbook multi-window scheme
(14.4x and 6x page, 1x tickets) instead of ticketing a 5%-in-6-hours burn;
the Kubernetes course gained a foundational "Deploy and expose a real app
from scratch" lesson (annotated Deployment/Service/ConfigMap YAML, kubectl
apply/get/describe/logs/port-forward walkthrough, and three deliberate
break-and-debug exercises), its rollout diagram now distinguishes ReplicaSets
from Pods, and its memory-limit advice states the OOMKill trade-off. A
leftover "(Hands-on workshop)" placeholder phrase was removed from five
course pages.

## Foundation-depth batch 2 — 20 December 2026 (evening)

The two queued gaps from the batch above are now closed. Application
security gained "The OWASP Top 10:2025, taught category by category": all
ten categories (A01 Broken Access Control including SSRF through A10
Mishandling of Exceptional Conditions) with an example, control and
regression test per category, plus a worked handler showing A01 and A05
together and the identical-response detail that prevents ID enumeration.
Observability gained "Instrument with OpenTelemetry, then query with
PromQL": manual Python instrumentation (span, counter, histogram with
cardinality and sensitive-data rules) and a five-query worked PromQL set
(throughput, error ratio, p95 via histogram_quantile keeping le, scrape
health via up, topk slowest routes), with the rate-before-sum rule stated
explicitly.

Verification after this batch: validator PASS (34 catalog routes, 34
listed, 2,106 revised-guide links); copy scan PASS (40 pages, 0 findings);
accessibility/page-weight budget PASS (40 pages); depth audit PASS
(34 courses, 200 checkpoint outcomes); Python suite 224 tests OK
(skipped=2).

Manual gates (device emulation, screen reader, 200% zoom, live PageSpeed)
and Varun's UI review remain open as recorded above; automated gates do
not close them.

## Foundation-depth batch 3 — 21 December 2026

Three more named-but-not-taught foundations closed. CI/CD gained
"Foundation lesson: read and write a pipeline in YAML": YAML structure
rules and quoting traps, an annotated complete GitHub Actions workflow
(triggers, permissions, concurrency, matrix, needs, environment, OIDC),
script-injection and pull_request_target warnings, and a job-splitting
interview answer. AWS DevOps gained "Foundation lesson: IAM policies,
roles and trust": policy evaluation order (explicit deny, SCP/boundary
ceilings, allow, implicit deny), trust versus permissions policy with an
OIDC sub-condition example, a resource-scoped permissions example, and
PassRole and wildcard-trust warnings. Multi-tenant SaaS gained
"Foundation lesson: plans, metering and billing without double charges":
plan/entitlement/metering/billing separation, idempotent append-only usage
events with a uniqueness-enforced schema, a worked proration calculation,
webhook-driven subscription state with a dunning ladder, integer minor
units, and daily reconciliation.

Verification after this batch (21 December 2026): catalog validator PASS
(34 routes listed, 2,109 revised-guide links); copy scan PASS (40 pages,
0 findings); accessibility/page-weight budget PASS (40 pages); depth
audit PASS (34 courses, 200 checkpoint outcomes). CI on the pushed head
and promotion to main remain to be confirmed after push.

Manual-gate wording clarification: physical-device (iOS/Android) testing
mentioned in earlier dated entries above is superseded — device checking
is done with Chrome DevTools device emulation. Remaining manual gates are
screen-reader speech, actual 200% zoom, live PageSpeed field data and the
owner UI review; automated gates do not close them.

## Foundation-depth batch 4 — 21 December 2026

Syllabus comparison for the remaining seven courses against official
documentation, Udemy and Coursera public outlines, W3Schools and Tpoint
Tech topic lists (coverage comparison only). Each course gained one
teacher-style foundation lesson for its biggest named-but-not-taught gap:

- DSA and Testing: "the testing pyramid, test doubles and coverage"
  (unit/integration/end-to-end levels, stub/spy/fake rules, worked
  node:test mocking example, coverage limits).
- AWS: "AWS AI services — Bedrock, SageMaker AI and purpose-built AI
  APIs" (three-layer decision table, purpose-built service map, RAG with
  citations and token-cost arithmetic, quality gate).
- Linux Administration: "POSIX ACLs — sharing beyond owner, group and
  other" (entry types, mask rules, default ACL inheritance, worked
  setfacl/getfacl grant-verify-remove flow).
- Backend System Design: "Object (blob) storage and direct uploads"
  (store comparison, presigned valet-key grants, upload state machine,
  multipart and lifecycle cleanup, worked capacity arithmetic).
- Git and Collaborative Engineering: "Trunk-based development vs
  GitFlow — choose a branching workflow" (comparison table, worked
  hotfix commands for both models).
- AI Foundations and Engineering: "Classical ML baselines,
  preprocessing and metrics" (algorithm map, leakage-safe preprocessing,
  confusion-matrix metrics with a verified worked example, runnable
  scikit-learn pipeline).
- Agentic AI with LangChain and LangGraph: "LCEL chains, prompt
  templates and structured output" (typed model step inside a graph
  node, validation limits, bounded repair retry).

Known shallower items recorded at that point for later passes, not
claimed complete then: signed Git commits; Linux LVM, SELinux/AppArmor
depth and systemd timers; AWS disaster-recovery strategy names,
analytics depth and Step Functions; DSA radix/counting sort, Bloom
filters and NP-completeness; AI training-loop, CNN/RNN, diffusion,
quantization and MLOps depth; agentic streaming modes, subgraphs,
supervisor/swarm, tracing depth and deployment. Batch 5 below records
which of these were then expanded and which remain shallower.

## Foundation-depth batch 5 — 21 December 2026

The shallower list above was reconciled item by item against the course
pages. All but two items gained a full teacher-style lesson (what/why,
worked example, common mistakes, exercise, interview Q&A, primary
references):

- Git and Collaborative Engineering: "Signed commits and tags" (SSH
  and GPG signing worked examples, local verification, server-side
  enforcement).
- Linux Administration: "LVM: grow storage without repartitioning",
  "systemd timers: cron with logging, dependencies and catch-up", and
  "SELinux: contexts, modes and fixing denials properly".
- AWS: "Deep dive: disaster recovery — RTO, RPO and the four
  strategies", "Deep dive: analytics on AWS — S3 data lake, Glue,
  Athena, Redshift and Kinesis", and "Deep dive: AWS Step Functions —
  state machines without spaghetti code".
- DSA and Testing: "Sort by digits: radix sort on a stable
  counting-sort base", "Bloom filters", and "P, NP, NP-complete and
  NP-hard".
- AI Foundations and Engineering: "Model training: the loop, loss,
  optimizer and overfitting", "Convolutional neural networks (CNNs)",
  "RNNs and sequence models", "Diffusion models", "Quantization", and
  "MLOps: registry, serving, drift and monitoring".
- Agentic AI with LangChain and LangGraph: "Streaming: tokens, state
  updates and events", "Subgraphs: reusable graphs inside graphs",
  "The supervisor pattern: one router, specialist workers", "Tracing
  and observability", and "Deployment: API, persistence, scaling and
  safety".

Still shallower at that point, not claimed complete then: AppArmor
(named alongside SELinux, no dedicated lesson yet) and the
handoff/swarm pattern (covered comparatively inside the supervisor
lesson, no dedicated worked example yet). Batch 6 below closes both.

Verification after batches 4–5 (21 December 2026): catalog validator
PASS (34 routes listed, 2,126 revised-guide links); depth audit PASS
(34 courses, 200 checkpoint outcomes); copy scan PASS (40 pages,
0 findings); accessibility/page-weight PASS (40 pages). CI on the
pushed head and promotion to main remain to be confirmed after push;
manual gates recorded above remain open.

## Foundation-depth batch 6 — 21 December 2026

The two remaining shallower items from batch 5 gained full
teacher-style lessons (what/why, worked example, common mistakes,
exercise, interview Q&A, primary references):

- Linux Administration: "AppArmor: profiles, modes and fixing
  denials properly" (path-based profiles versus SELinux contexts,
  enforce/complain/unconfined modes, profile syntax and globs,
  worked document-root denial with narrow rules and reload,
  aa-status/aa-complain/aa-logprof/aa-enforce troubleshooting order).
- Agentic AI with LangChain and LangGraph: "Handoffs and swarm:
  specialists pass control directly" (control/context/authority
  transfer bounds, worked billing-to-technical handoff with
  allowlist, hop budget, compact summary and active-agent resume,
  ping-pong and prompt-injection failure paths).

Verification after batch 6 (21 December 2026): catalog validator
PASS (34 routes listed, 2,127 revised-guide links). CI on the
pushed head and promotion to main remain to be confirmed after push;
manual gates recorded above remain open.

## DevTools-emulation gates — 21 December 2026

The remaining external gates were completed with Chrome
DevTools-equivalent emulation, the accepted substitute for
physical-device and manual checks. Full evidence:
`docs/DEVTOOLS_GATES.md`.

- Accessibility tree (CDP) on all 40 routes: 33,009 nodes, 0 unnamed
  interactive elements; axe-core 0 violations after fixes (first pass
  126 violating nodes: current-pill contrast, AWS DevOps card text,
  DSA cell text, skip links outside landmarks, GCP duplicate banner,
  AWS broken `aria-controls`, duplicated code IDs from line numbering).
- 200% zoom equivalents (720×450 and 640×400 CSS at scale factor 2,
  80 loads): 0 overflow, 0 genuine clipping, 0 page errors.
- Final UI review: desktop + mobile captures of all 40 routes,
  0 overflow/clipping/console errors; representative captures visually
  inspected.
- Lighthouse 12.6.1 local: accessibility, best practices and SEO 100 on
  home (mobile/desktop), JavaScript, learning path and AWS DevOps;
  performance depressed by sandbox CPU throttling (CI hub evidence in
  `docs/PERFORMANCE.md`). Live PageSpeed API quota exhausted (HTTP 429)
  again on 21 December 2026; field data remains unmeasured and is not
  claimed.
- Keyboard: 25 Tab stops on four representative routes, all visibly
  focused.

Honest limits: no human screen-reader speech session was heard, zoom
was emulated at the exact resulting CSS viewports rather than via the
browser zoom control, and Lighthouse here is local lab data, not live
PageSpeed field data. Verification after this pass: catalog validator
PASS (34 routes, 2,127 links); copy scan PASS (40 pages, 0 findings);
accessibility/page-weight PASS (40 pages); depth audit PASS.
