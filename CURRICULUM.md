# Curriculum coverage matrix

Use this map to choose what to learn, what to practice, and what to verify next. The [course catalog](./courses.json) owns listing and visibility; the [learner evidence checklist](./LEARNER-EVIDENCE.md) owns lab commands, prerequisites and evidence boundaries. The [practice index](./practice.html) renders listed rows for learners without JavaScript. Use the [interview practice guide](./interview-practice.html) for an original scenario, an exercise prompt, and a review question for each listed course. Neither catalog status nor one successful exercise certifies expertise.

Start with the [four-week full-stack path](./learning-path.html) for a guided refresher, or the [AWS DevOps track](./aws-devops-track.html) for an operations-focused plan. Use each row's foundation as a self-check, then reproduce the local exercise and write down what the result did not prove.

## What counts as a verified lesson

1. State prerequisites and a measurable beginner outcome.
2. Explain the mechanism, invariants, constraints, common failure modes and tradeoffs. Show a diagram with a textual equivalent where a flow is material.
3. Include an original production scenario, a runnable exercise with expected result and a troubleshooting checkpoint. Use synthetic data and free local resources by default.
4. Tie claims to official, version-appropriate sources; record the affected runtime and verification commands.
5. Record independent evidence for runnable exercises, local links/anchors and keyboard/mobile usability. Hosted functionality requires separate hosted verification. A draft, green build, or passing unit test alone does not mean a guide is complete.

## Course coverage by catalog order

**Local** means one or more bounded representative exercises have been run. **Shared** means an exercise belongs to another course; **Gap** means no dedicated runnable proof. **Hidden** means not listed in the catalog. The last column is a concrete remaining check, not a claim that it is the only missing advanced topic. The site is static: unlisted does not mean private.

| Course ID | Foundation to explain | Representative practice | Evidence | Professional checkpoint still open |
| --- | --- | --- | --- | --- |
| dsa-testing | Arrays, maps, invariants, heaps and complexity | Binary search, dependency and routing oracles, and [weighted interval DP](./dsa-testing.html#weighted-interval-dp) with a 4,096-dataset oracle; [offline connectivity](./dsa-testing.html#offline-connectivity) with 736 graph timelines | Local | Online dynamic connectivity, other DP patterns and large-input performance |
| nextjs | App Router and server-client boundaries | Local two tag production fixture plus streamed fallback and segment recovery | Hidden | Authorization, client navigation coverage and real deployment remain unverified |
| javascript | Values, closures, prototypes, promises | Cancelable typeahead, real loopback HTTP and keyboard combobox | Local | Manual assistive technology, mobile/IME, and hosted transport behavior |
| typescript | Strict nulls, narrowing, unknown JSON | Strict lookup plus packed Node ESM and dual-format compatibility labs | Local | Bundler and older Node compatibility; package API evolution |
| react | State, effects, refs and component inputs | Optimistic changes, cross-tab draft isolation and real version-conflict review | Local | Ambiguous writes after lost replies, draft retention and manual assistive technology |
| materialui | Theme, slots, controls and breakpoints | Settings form, 320px layout and keyboard focus | Local | Contrast across states and manual assistive technology |
| mongodb | Documents, indexes, aggregation, explain | Compound index and logical restore | Local | Point-in-time recovery and replication behavior |
| nodejs | Event loop, async I/O, streams | Bounded streams, staged file publication and real HTTP drain before resource close | Local | Database cursor cancellation, process heap, power-loss durability, and real orchestrator timing |
| expressjs | Ordered middleware, validation, errors | Request IDs, validation and controlled proxy metadata | Local | Production ingress and graceful shutdown evidence |
| fastapi | Typed routes, Pydantic and dependency injection | OpenAPI responses and PostgreSQL rollback | Local | Deployment ingress, migrations and connection pooling |
| restapi | Methods, status, conditional requests | Retry-After, real HTTP cancellation and conditional writes | Local | Distributed compare-and-swap, durable replay and ambiguous transport failures |
| seo | Crawl, canonical, index and metadata | Compare source and rendered markup across two routes | Local | External crawler and indexing evidence |
| accessibility | Semantics, keyboard, accessible names | Reservation form focus, validation, narrow reflow and real 400% Chrome zoom | Local | Manual screen-reader speech, native Safari/device coverage and site-wide audit |
| crossbrowser | Feature detection and graceful fallbacks | Narrow dialog and focus across three browser engines | Local | Native Safari, mobile devices and assistive technology |
| aws | Identity, networks, compute and storage | S3 service continuation versus CLI resume in a loopback fixture | Local | Hosted IAM, target health, costs and authorized rollback |
| linux | Processes, sockets, permissions and logs | No listener versus HTTP readiness in Linux | Local | Real systemd unit behavior in a suitable disposable VM |
| docker | Images, volumes, networks and processes | Non-root replacement plus archive verification, restore and checksum rejection | Local | Live database consistency, offsite recovery and multi-writer policy |
| frontend-system-design | Rendering, data flow and state ownership | Bounded feed and SQLite-backed cursor retention across process restart | Local | Accessible virtualization, storage scaling and field interaction latency |
| backend-system-design | Consistency, queues, transactions and recovery | Outbox replay and simultaneous claims, lease takeover and fenced acknowledgements | Local | Broker failures, cross-host time and deduplication retention |
| redis | Cache-aside, eviction, expiry and fallback | Real eviction/outage, process-local coalescing and six Redis lease clients | Local | Cross-host transport, real origin load and replicated failover |
| kafka | Topics, partitions, groups and offsets | Pinned local consumer crash and replay across separate clients | Hidden | Broker restart, dynamic rebalancing, schema evolution and full guide review |
| multitenant-saas | Identity, tenant keys and data boundaries | PostgreSQL transaction scope and authorization lifecycle for queued SQLite exports | Local | Tenant API, cache and distributed worker/storage boundaries |
| web-platform-foundations | Semantic HTML, CSS layout, forms and HTTP | Native POST, 422 and 303; SQLite replay through lost reply, restart, conflict and concurrent duplicates | Local | Distributed/hosted replay and a manual browser and accessibility matrix |
| cicd-infrastructure | Immutable builds, deployment identity and drift | Digest-qualified release, readiness failure and schema check | Local | Registry provenance and authenticated deployment |
| kubernetes-orchestration | Pods, Deployments, Services and probes | Readiness failure, Service HTTP and rollback on local kind | Local | Managed networking and real capacity or autoscaling |
| observability-sre | Signals, SLIs, error budgets and runbooks | Pinned local pipeline, separate scrape failure, and a single transient webhook 503 retry | Local | Repeated failures, real paging, TLS/secret handling and HA |
| application-security-privacy | Trust boundaries and data minimization | Field projection and SQLite telemetry retention | Local | Production logging, backup retention and physical erasure |
| git-team-workflows | History, branching, review and conflict resolution | Temporary repo conflict/recovery and deterministic bisect (exact vs skipped verdict) | Local | Organization policy, merge topology and flaky historical builds |
| postgresql-booking | Relational constraints, queries and transactions | Conflict, schema expansion/contraction and named WAL recovery | Local | Managed backups, production lock behavior and recovery goals |
| python-backend-foundations | Types, iterators, packaging and errors | Deterministic incident-event CLI and bounded TaskGroup collector | Local | Long-running hosted transport, retry strategy and telemetry |
| aws-devops-track | Linux, delivery, infrastructure and incident response | Rollout incident with exact artifact and rollback or schema block | Local | Authorized hosted recovery and real user-impact evidence |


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
| Next.js | App Router, project structure and interview examples exist; hidden. | Pinned Next.js 16.4.5 checks verify targeted cache refresh, a real streamed loading state and recovery from a late upstream failure. The guide stays hidden pending authorization, wider browser and deployment evidence and broader review. |
| JavaScript | [Typeahead lab](./javascript.html#typeahead-lab) verifies a stale response cannot paint, plus debounce, current error and teardown. | [HTTP combobox](./javascript.html#typeahead-http-combobox) adds real loopback requests with Chromium cancellation, keyboard selection/dismissal and 320px checks. Manual assistive technology, mobile/IME, and hosted performance remain separate. |
| React | [Optimistic board](./react.html#optimistic-recovery-lab) verifies independent row updates, rejection, retry and keyboard route/focus behavior on pinned React 19.3.1. | [Draft recovery](./react.html#draft-recovery-lab) verifies per-ticket reload, keyboard focus, revision review and denied storage in Chromium. Two browser editors in the [version-conflict exercise](./react.html#server-save-conflict-lab) verify real HTTP 412, correct review and explicit resubmission. [Cross-tab drafts](./react.html#cross-tab-draft-lab) independently own each draft and cancel deferred writes when discarded. Lost replies after server commit, draft retention and manual assistive technology remain open. |
| Material UI | [Settings dialog](./materialui.html#settings-token-lab): pinned MUI 7.3.9, rendered theme tokens, 320px reflow, exact 720px breakpoint, validation and keyboard focus return in Chrome. | Audit contrast across states, manual screen-reader output and other target browsers/devices. |
| MongoDB | BSON, CRUD, indexes and aggregation covered. | [Ticket-query and logical restore lab](./mongodb.html#compound-index-restore-lab): 1,200 to 34 examined documents; verify restored rows, counts, index key order and eligible winning plan. Point-in-time restore and operational objectives remain follow-up. |
| Node.js | [Slow-reader exercise](./nodejs.html#stream-backpressure-lab) verified on Node.js 22.23.2: only 5 of 80 objects generated before drain; completion, cancellation and sink error all close both streams. | [Staged file export](./nodejs.html#staged-file-export-lab) verifies byte equality, active cancellation, ordinary-failure cleanup and preserved last-good output on Linux. The [HTTP drain exercise](./nodejs.html#http-drain-lab) orders accepted response completion before resource close and verifies a forced socket deadline. A database cursor, heap measurements, and real orchestrator timing remain separate. |
| Express | Routing, middleware and error handling covered. | [Middleware and proxy lab](./expressjs.html#middleware-proxy-lab): Express 5.2.1 verifies early validation, concurrent request IDs, controlled proxy metadata and listener cleanup. Production proxy topology remains untested. |
| FastAPI | Pydantic v2, request parameters and dependency concepts covered. | [Contract and rollback lab](./fastapi.html#openapi-rollback-lab): exact request/response schemas, 201/409/422, and real PostgreSQL rollback on second write; corrected retry commits both records. Network ingress, migrations and pooling remain untested. |
| REST API | Corrected retry example that excluded 429 despite recommending its header and treated all 5xx alike. | The new retry-decision lab checks replay, standard HTTP-date input, deadlines and exhausted attempts. The [transport lab](./restapi.html#abortable-retry-lab) verifies abort during backoff and inside the response body. Production still needs durable idempotency outcomes and endpoint-specific contracts. |
| SEO | Crawl/indexing, robots and sitemaps covered. | [Two-route source/rendered audit](./seo.html#source-rendered-lab): real Chrome confirms stable product head and detects preview canonical, description, and noindex drift. Actual crawler/index evidence remains follow-up. |
| Accessibility | Semantic markup, ARIA and WCAG basics covered. | [Reservation form browser audit](./accessibility.html#reservation-audit): keyboard, 320 CSS px reflow, no-JS validation, and exposed alert semantics verified. [Native Chrome zoom](./accessibility.html#reservation-native-zoom) verifies real 400%, keyboard focus and a failing overflow control. Manual screen-reader speech, target-browser/device zoom and site-wide audit remain open. |
| Cross-browser | Engines, feature detection and fallbacks covered. | [Reservation modal matrix](./crossbrowser.html#reservation-dialog-lab): same 320 CSS px form and keyboard modal tests passed in pinned Chromium 153, Firefox 155 and Playwright WebKit 26.6 on Windows; Safari/mobile and assistive technology remain untested. |
| AWS | Four-guide rollout lab is live; only synthetic local evidence. | Trace identity, task startup, target health and rollback in an expressly approved sandbox; no hosted claim until then. |
| Linux | [Process/socket lab](./linux.html#process-socket-lab) verifies a startup exit, living PID without a listener, HTTP 503 with a listener and HTTP 200 recovery in disposable Linux. | Verify a failed unit and restart policy with a dedicated systemd environment; this container does not run systemd. |
| Docker | [Docker replacement lab](./docker.html#volume-replacement-lab) verifies build-only marker exclusion, runtime UID 1000, graceful stop, and persistence across distinct containers. | The [volume restore lab](./docker.html#volume-restore-lab) verifies files, snapshot cut-off and no writes on digest mismatch. Database crash durability, offsite recovery and multi-writer policy remain separate. |
| Frontend system design | [Bounded feed](./frontend-system-design.html#bounded-feed-lab) measures local layout and verifies keyboard paging. [Stable cursors](./frontend-system-design.html#stable-activity-cursor-lab) verify retained snapshot traversal and expiry over real loopback HTTP. | [Durable cursors](./frontend-system-design.html#durable-activity-cursor-lab) verify continuation and eviction after a fresh process. Production storage, browser restart UX, accessible virtualization and field INP remain separate. |
| Backend system design | [SQLite outbox lab](./backend-system-design.html#outbox-replay-lab) verifies real child exits before and after transaction commits, persistent replay and one projection effect. | [Relay lease fencing](./backend-system-design.html#outbox-lease-lab) verifies concurrent claims, stale tokens and a late duplicate. Verify durable broker behavior, cross-host timing and deduplication retention separately. |
| Redis | Corrected cursor guarantees, ACL grant guidance and the process-memory cap claim. | [Real Redis eviction and outage workshop](./redis.html#cache-fallback-lab): cold miss, hit, detected eviction, source fallback and refill, stopped Redis with correct origin response. The [process-local single-flight lab](./redis.html#cache-singleflight-lab) proves fewer origin calls, shared error recovery, independent cancellation and distinct keys. The [cross-worker Redis lease](./redis.html#redis-lease-lab) uses six processes against one real Redis (6 vs 1 synthetic origin reads, bounded timeout and expired-token rejection). Real database load, cross-host transport and replicated failover remain separate. |
| Kafka | Kafka 4.3.2 workshop verifies a consumer process exit, actual committed-offset resumption, and isolated audit replay against a disposable broker. | Still hidden: verify durable broker restart, group reassignment and schema compatibility, then review the full guide before exposing it. |
