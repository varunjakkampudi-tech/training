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
| [CI/CD and infrastructure as code (workshop)](./cicd-infrastructure.html) | Build artifacts, permissions, OIDC, pipelines, Terraform state, drift and rollback | Validate an offline module and simulate a failed deploy | [Official material](https://developer.hashicorp.com/terraform/language/state) |
| [Kubernetes and orchestration (workshop)](./kubernetes-orchestration.html) | Pods, Deployments, Services, probes, config, resources and rollouts | Roll out a bad local container, inspect events and prove recovery | [Official material](https://kubernetes.io/docs/tutorials/kubernetes-basics/) |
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
