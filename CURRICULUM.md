# Curriculum coverage matrix

Draft quality tracker for the existing 21-entry catalog, not a publication inventory or a claim that all listed outcomes are currently taught. Match the catalog's live flags rather than revealing hidden guides. The [AWS DevOps track](./aws-devops-track.html), eight workshops below and additional DSA chapter are work in progress.

## What counts as a verified lesson

1. State prerequisites and a measurable beginner outcome.
2. Explain the mechanism, invariants, constraints, common failure modes and tradeoffs. Show a diagram with a textual equivalent where a flow is material.
3. Include an original production scenario, a runnable exercise with expected result and a troubleshooting checkpoint. Use synthetic data and free local resources by default.
4. Tie claims to official, version-appropriate sources; record the affected runtime and verification commands.
5. Record independent evidence for runnable exercises, local links/anchors and keyboard/mobile usability. Hosted functionality requires separate hosted verification. A draft, green build, or passing unit test alone does not mean a guide is complete.

Status vocabulary: **inventory** = catalog entry mapped, lesson audit pending; **wip** = partial catalog content; **draft-expand** = new local content, full review pending; **hidden-review** = do not publish from a visibility flag alone. Record later lesson verification with actual test evidence, revision, and known gaps.

| Guide | Beginner outcomes to inventory | Professional outcomes to verify | Representative lab and exit evidence | State |
| --- | --- | --- | --- | --- |
| [dsa-testing](./dsa-testing.html) | Arrays, maps, stacks and queues; invariants; Big-O | Trees, heaps, graphs, shortest paths, DP, testing levels and performance | Release dependencies; require independent order and cycle oracle | draft-expand |
| [nextjs](./nextjs.html) | App Router, server/client split, layouts, data fetching | Caching, streaming, mutation, auth, errors, migration and deploy | Product catalog; verify freshness, auth and keyboard navigation | hidden-review |
| [javascript](./javascript.html) | Values, equality, scope, closures, prototypes, arrays, promises | Microtasks, modules, iterators, cancellation, memory and performance | Cancelable typeahead; test stale responses and cleanup | inventory |
| [typescript](./typescript.html) | Inference, unions, literals, interfaces, strict nulls, narrowing, unknown | Generics, mapped and conditional types, compiler options, declaration/module boundaries | Ticket responses; runtime cases plus negative compile fixtures | wip |
| [react](./react.html) | JSX, events, state, effects, refs, context, routing | External cache, optimistic updates, concurrent rendering, error boundaries and profiling | Task board; prove race-safe updates and preserved input | inventory |
| [materialui](./materialui.html) | Theme, common controls, responsive breakpoints and forms | Component slots, theming overrides, contrast, keyboard navigation and bundle cost | Accessible settings UI; verify focus and reduced motion | inventory |
| [mongodb](./mongodb.html) | Documents, CRUD, aggregation, validation and indexing | Compound indexes, query plans, transactions, replication, sharding and backups | Ticket history feed; compare explain plans and restore sample | inventory |
| [nodejs](./nodejs.html) | Modules, process, HTTP, buffers, event loop and errors | Streams, backpressure, workers, graceful shutdown, diagnostics and profiling | Streaming export; verify bounded memory and cancellation | inventory |
| [expressjs](./expressjs.html) | Routes, middleware, validation and HTTP errors | Trust proxy configuration, identity, middleware order, observability and shutdown | Request API; integration-test identity and failure response | inventory |
| [fastapi](./fastapi.html) | Typed routes, Pydantic, dependency injection and tests | Async boundaries, database sessions, migrations, concurrency and OpenAPI | Service reservation; contract test and database rollback | inventory |
| [restapi](./restapi.html) | Methods, status codes, headers, resource naming and validation | ETags, idempotency, pagination, rate limits, versioning and contracts | Ticket create/read; verify same-key replay and stable cursor | inventory |
| [seo](./seo.html) | Crawling, indexing, canonical, snippets and sitemap | Rendering, structured data, localization and web performance | Product content; compare source/rendered output and canonical URLs | inventory |
| [accessibility](./accessibility.html) | Semantic HTML, accessible names, keyboard and forms | Focus management, status announcements, WCAG audit, zoom and assistive tech | Task board; record keyboard, screen-reader and reflow evidence | inventory |
| [crossbrowser](./crossbrowser.html) | Feature detection, viewport, images and CSS fallbacks | Compatibility support policy, browser matrix and regression diagnosis | Responsive form; test Chromium, Firefox and WebKit | inventory |
| [aws](./aws.html) | IAM, networking, compute, storage and messaging | ECS, serverless, protected CI, infrastructure as code, monitoring and recovery | Incident API; see local AWS DevOps draft; separate hosted proofs | draft-expand |
| [linux](./linux.html) | Filesystem, users, ownership, processes, shell and networking | systemd, storage, investigation, patching and logs | Run a failed API as a service; identify exit cause and verify restart | inventory |
| [docker](./docker.html) | Images, layers, ports, volumes, networks and Compose | Multi-stage builds, non-root users, caps, signals and shutdown | App/database lab; re-create app and verify storage and clean shutdown | inventory |
| [frontend-system-design](./frontend-system-design.html) | Requirements, rendering, state, API lifecycle and accessibility | Virtualization, caching, SSR tradeoffs, design systems and observability | Activity feed; define latency and accessibility evidence | inventory |
| [backend-system-design](./backend-system-design.html) | Capacity, data models, consistency, load distribution and caching | Outbox, duplicate delivery, sharding, isolation, recovery and SLOs | Multi-tenant task board; test isolation/replay and review recovery design | inventory |
| [redis](./redis.html) | Data structures, expiration, cache patterns and clients | Persistence, eviction, replication, clusters, locks and hot keys | Product availability cache; measure fallback on cache loss | inventory |
| [kafka](./kafka.html) | Logs, topics, partitions, producers, groups and offsets | Rebalance, ordering, replay, schemas, streams, lag and delivery semantics | Order stream; verify duplicate handling and schema changes | hidden-review |

## Additions that fill distinct gaps

Do not turn a cross-link into duplicate lessons. Teach fundamentals once, then tie the specialist guides to the original chapter and build on the same synthetic projects.

| Planned course | Lesson groups | Demonstrable outcome | Primary reference |
| --- | --- | --- | --- |
| [Web platform foundations (workshop)](./web-platform-foundations.html) | Semantic HTML, forms, CSS cascade, layout, responsive design, DOM, events, HTTP, browser storage | Keyboard-friendly order form usable without JS | [Official material](https://developer.mozilla.org/en-US/curriculum/) |
| [Git and collaborative engineering (workshop)](./git-team-workflows.html) | Commits, history, branching, review, merge vs rebase, recovery and CI hygiene | Resolve a conflict in a synthetic repo and prove restored state | [Official material](https://git-scm.com/book/en/v2) |
| [SQL and PostgreSQL (workshop)](./postgresql-booking.html) | Modeling, joins, indexes, query plans, isolation, migrations, backup and restore | Build a reservation system and reproduce conflicting writes | [Official material](https://www.postgresql.org/docs/current/tutorial.html) |
| [Python foundations (workshop)](./python-backend-foundations.html) | Types, packaging, virtual environments, exceptions, iterators, typing and concurrency | Transform incident fixtures with deterministic CLI and tests | [Official material](https://docs.python.org/3/tutorial/) |
| [CI/CD and infrastructure as code (workshop)](./cicd-infrastructure.html) | Build artifacts, permissions, OIDC, pipelines, Terraform state, drift and rollback | Validate an offline module and [verify digest-pinned promotion, HTTP failure and schema-gated rollback](./cicd-infrastructure.html#artifact-recovery) locally | [Official material](https://developer.hashicorp.com/terraform/language/state) |
| [Kubernetes and orchestration (workshop)](./kubernetes-orchestration.html) | Pods, Deployments, Services, probes, config, resources and rollouts | [Local kind lab](./kubernetes-orchestration.html#live-rollout): verify readiness failure, stable EndpointSlices and live Service HTTP, then prove rollback | [Official material](https://kubernetes.io/docs/tutorials/kubernetes-basics/) |
| [Observability and SRE (workshop)](./observability-sre.html) | Signals, correlation, SLI/SLO, error budget, alerting, runbooks and postmortems | Use synthetic traces and run a latency incident drill | [Official material](https://opentelemetry.io/docs/concepts/) |
| [Application security and privacy (workshop)](./application-security-privacy.html) | Trust boundaries, least privilege, secret management, dependency hygiene and retention | Defensive design review for a synthetic ticketing app; verify access boundaries | [Official material](https://owasp.org/www-project-application-security-verification-standard/) |

## Build order

1. Web/Git foundations, TypeScript depth, DSA and software-testing progression.
2. Python, SQL and PostgreSQL; extend the existing task-board capstone with persistence and contract evidence.
3. Ship and operate a small app from a 12–16 week AWS DevOps path: CI/CD, IaC, ECS, optional Kubernetes, observability and recovery.
4. Re-audit each existing specialist guide for missing foundations, advanced tradeoffs and original worked exercises. Reverify the live catalog separately after publication.

## DevOps lab verification checkpoint

The [HTTP rollout lab](./aws-devops-track.html#http-rollout) connects AWS, Linux, Docker and the DevOps path. Test both the actual HTTP readiness contrast and safe rollback with `node --test examples/http-rollout-lab.test.mjs`. This closes one operations exercise gap, not each specialist guide review or hosted-platform validation.

Separate Docker verification on Docker Desktop Engine 29.8.0 used two temporary containers from a local Node 22 image: a container-loopback listener returned 200 inside but was unreachable through the Windows loopback port mapping; binding to the container interfaces restored host HTTP 200. The test containers were removed. This is local networking evidence only.

## Specialist guide depth review: first pass

Baseline: 19 original guides other than the revised DSA and TypeScript lessons. Section inventories and targeted examples were checked to identify practical gaps; this is not an all-topic accuracy or accessibility sign-off. “Corrected” means the named defect was addressed, not the entire guide was verified. Next.js and Kafka remain hidden pending separate review.

| Guide | Current evidence or concrete correction | Next proof needed before marking the guide verified |
| --- | --- | --- |
| Next.js | App Router, project structure and interview examples exist; hidden. | Pin a supported major; prove fetch/cache revalidation, auth boundary and loading/error states in a runnable App Router project. |
| JavaScript | [Typeahead lab](./javascript.html#typeahead-lab) verifies a stale response cannot paint, plus debounce, current error and teardown. | Extend the result-list fixture with a production transport contract and accessible keyboard selection if building a real combobox. |
| React | [Optimistic board](./react.html#optimistic-recovery-lab) verifies independent row updates, rejection, retry and keyboard route/focus behavior on pinned React 19.3.1. | Add canonical server reconciliation for ambiguous writes and dedicated accessibility and draft-preservation evidence. |
| Material UI | [Settings dialog](./materialui.html#settings-token-lab): pinned MUI 7.3.9, rendered theme tokens, 320px reflow, exact 720px breakpoint, validation and keyboard focus return in Chrome. | Audit contrast across states, manual screen-reader output and other target browsers/devices. |
| MongoDB | BSON, CRUD, indexes and aggregation covered. | [Ticket-query and logical restore lab](./mongodb.html#compound-index-restore-lab): 1,200 to 34 examined documents; verify restored rows, counts, index key order and eligible winning plan. Point-in-time restore and operational objectives remain follow-up. |
| Node.js | [Slow-reader exercise](./nodejs.html#stream-backpressure-lab) verified on Node.js 22.23.2: only 5 of 80 objects generated before drain; completion, cancellation and sink error all close both streams. | Add an actual cursor or filesystem producer with cancellation and partial-output handling; object queue evidence is not a heap measurement. |
| Express | Routing, middleware and error handling covered. | [Middleware and proxy lab](./expressjs.html#middleware-proxy-lab): Express 5.2.1 verifies early validation, concurrent request IDs, controlled proxy metadata and listener cleanup. Production proxy topology remains untested. |
| FastAPI | Pydantic v2, request parameters and dependency concepts covered. | [Contract and rollback lab](./fastapi.html#openapi-rollback-lab): exact request/response schemas, 201/409/422, and real PostgreSQL rollback on second write; corrected retry commits both records. Network ingress, migrations and pooling remain untested. |
| REST API | Corrected retry example that excluded 429 despite recommending its header and treated all 5xx alike. | The new retry-decision lab checks replay, standard HTTP-date input, deadlines and exhausted attempts. A separately tested production client still needs abortable transport, persistence of idempotency outcomes and additional endpoint-specific contracts. |
| SEO | Crawl/indexing, robots and sitemaps covered. | [Two-route source/rendered audit](./seo.html#source-rendered-lab): real Chrome confirms stable product head and detects preview canonical, description, and noindex drift. Actual crawler/index evidence remains follow-up. |
| Accessibility | Semantic markup, ARIA and WCAG basics covered. | [Reservation form browser audit](./accessibility.html#reservation-audit): keyboard, 320 CSS px reflow, no-JS validation, and exposed alert semantics verified. Real 400% zoom and manual screen-reader speech remain follow-up. |
| Cross-browser | Engines, feature detection and fallbacks covered. | [Reservation modal matrix](./crossbrowser.html#reservation-dialog-lab): same 320 CSS px form and keyboard modal tests passed in pinned Chromium 153, Firefox 155 and Playwright WebKit 26.6 on Windows; Safari/mobile and assistive technology remain untested. |
| AWS | Four-guide rollout lab is live; only synthetic local evidence. | Trace identity, task startup, target health and rollback in an expressly approved sandbox; no hosted claim until then. |
| Linux | [Process/socket lab](./linux.html#process-socket-lab) verifies a startup exit, living PID without a listener, HTTP 503 with a listener and HTTP 200 recovery in disposable Linux. | Verify a failed unit and restart policy with a dedicated systemd environment; this container does not run systemd. |
| Docker | [Docker replacement lab](./docker.html#volume-replacement-lab) verifies build-only marker exclusion, runtime UID 1000, graceful stop, and persistence across distinct containers. | Test database crash durability, volume backup/restore and multi-writer policy separately. |
| Frontend system design | [Bounded activity feed](./frontend-system-design.html#bounded-feed-lab) measures row/element count and synchronous layout and verifies keyboard paging in Chrome. | Test server cursor integrity, accessible virtualization, wider browsers and field INP separately. |
| Backend system design | [SQLite outbox lab](./backend-system-design.html#outbox-replay-lab) verifies real child exits before and after transaction commits, persistent replay and one projection effect. | Test a durable broker, deduplication retention, relay concurrency, and recovery timing separately. |
| Redis | Corrected cursor guarantees, ACL grant guidance and the process-memory cap claim. | [Real Redis eviction and outage workshop](./redis.html#cache-fallback-lab): cold miss, hit, detected eviction, source fallback and refill, stopped Redis with correct origin response. The [process-local single-flight lab](./redis.html#cache-singleflight-lab) proves fewer origin calls, shared error recovery, independent cancellation and distinct keys. Next: multi-instance coordination and origin load with a real cache client. |
| Kafka | Log abstraction, architecture and streaming topics covered; hidden. | Run a pinned local broker and prove consumer restart, safe replay, and schema compatibility before exposing the guide. |
