# Learner evidence checklist

This is a checklist of **representative exercises**, not a completion certificate or a copy of the [curriculum depth audit](./CURRICULUM.md). Each row names the owner of the exercise and the boundary of its evidence. A linked exercise may support another guide, but should not be counted twice as an independent lab.

- **Local:** a bounded check has been run in a local fixture. Reproduce it for your own record.
- **Shared:** reproduce the named owner’s exercise; it does not sign off the referring guide.
- **Gap:** no dedicated runnable proof is claimed for that course here.
- **Hidden:** catalog visibility is unchanged; keep this as an inventory entry, not a release recommendation.
- **Manual/hosted:** mark as not run unless you observed it separately on the actual target. Do not substitute fixture checks, unit tests, or emulator results.

Run commands from the repository root except where a setup guide says otherwise. Start with the zero-install Node and Python exercises. For browser, database, package, or container labs, follow the linked guide’s pinned prerequisites and cleanup instructions. Use synthetic data and disposable resources; skip hosted work unless you have authorization.

| Course ID | Scope | Exercise owner and reproduction | Keep as evidence | Not proven by this run |
| --- | --- | --- | --- | --- |
| dsa-testing | Local | [DSA labs](./dsa-testing.html): `node --test examples/lower-bound.test.mjs examples/dependency-plan.test.mjs`; [least-cost routing](./dsa-testing.html#least-cost-routing): `node --test examples/cheapest-route.test.mjs` | Boundary cases, exhaustive topology oracle, and 6,561 weighted routing endpoint cases | Larger graph performance and wider data structures/dynamic programming |
| nextjs | Hidden | Unlisted two tag production fixture | Count local origin reads and verify targeted refresh | Loading states, auth and deployment remain unverified |
| javascript | Local | [Typeahead](./javascript.html#typeahead-lab): `node --test examples/cancelled-typeahead.test.mjs`; [HTTP combobox](./javascript.html#typeahead-http-combobox): `python -B examples/verify-typeahead-http.py` after browser setup | Stale-result guard, real canceled HTTP, keyboard navigation, 503/empty states and narrow layout | Hosted transport, manual assistive technology, and mobile/IME |
| typescript | Local | [Strict lookup](./typescript.html) and [packed ESM package](./typescript.html#packed-esm-package): pinned compiler and local package harness | Negative diagnostics, exact tarball, independent type/runtime consumer and rejected private subpath | CommonJS/bundlers, API evolution and registry publication |
| react | Local | [Optimistic board](./react.html#optimistic-recovery-lab) and [draft recovery](./react.html#draft-recovery-lab), and [HTTP save conflict](./react.html#server-save-conflict-lab): pinned fixture and browser harness in the guide | Optimistic rejection/retry; 320px draft recovery; two browser editors verify HTTP 412, retained text and explicit resubmission | Lost-reply reconciliation, multi-tab browser-draft coordination and manual screen-reader output |
| materialui | Local | [Workspace settings](./materialui.html#settings-token-lab): use pinned local install and run `npm test` in `examples/mui-settings` | Theme tokens, 320px reflow, exact 720px breakpoint, keyboard dialog and invalid field semantics | Manual screen readers, full contrast and cross-browser/device coverage |
| mongodb | Local | [Index and restore](./mongodb.html#compound-index-restore-lab): `python -B examples/mongodb-index-restore.py` | Explain comparison and restored rows/index | Replica sets, recovery objectives and point-in-time restore |
| nodejs | Local | [Backpressure](./nodejs.html#stream-backpressure-lab): `node --test examples/stream-backpressure.test.mjs`; [staged file export](./nodejs.html#staged-file-export-lab): `node --test examples/file-export.test.mjs`; [HTTP drain](./nodejs.html#http-drain-lab): `node --test examples/http-drain.test.mjs` | Queue bounds, staged file cleanup and preserved output, accepted HTTP response before dependency close, and forced socket deadline | Process signals, production ingress/data, power-loss durability, competing writers, or heap use |
| expressjs | Local | [Middleware/proxy](./expressjs.html#middleware-proxy-lab): use the pinned Express setup and verifier | Validation, request identity and controlled proxy context | Production ingress topology |
| fastapi | Local | [Contract and rollback](./fastapi.html#openapi-rollback-lab): `python -B examples/fastapi-openapi-rollback.py` after pinned setup | Contract responses and transactional rollback/retry | Ingress, migrations, and pooling |
| restapi | Local | [Retry decisions](./restapi.html#retry-lab): `node --test examples/http-retry-policy.test.mjs` | Retry-After and deadlines; [conditional writes](./restapi.html#conditional-document-lab) verify 304, 412, 428 and one winner across concurrent writes | Distributed compare-and-swap, general ETag parsing and durable replay |
| seo | Local | [Source/rendered audit](./seo.html#source-rendered-lab): `python -B examples/seo-source-rendered.py` | Correct product and detected preview drift | Indexing, ranking and external crawler behavior |
| accessibility | Local | [Reservation browser audit](./accessibility.html#reservation-audit) and [native zoom](./accessibility.html#reservation-native-zoom): run the Node and Python verifiers in the guide | Keyboard error semantics, simulated 320px and actual 400% Chrome reflow, plus failing overflow control | Manual screen-reader speech, other browsers/devices and site-wide audit |
| crossbrowser | Local | [Dialog matrix](./crossbrowser.html#reservation-dialog-lab): `node examples/verify-reservation-dialog.mjs` after pinned setup | Tested Chromium, Firefox and WebKit engine results | Native Safari/iOS and manual assistive tech |
| aws | Local | [Bounded S3 inventory](./aws.html#s3-pagination-lab): `python -B examples/aws-s3-pagination/verify.py` with the pinned CLI image | Service continuation, aggregated five keys, CLI resume 2+2+1, rejected invalid token | Hosted S3, IAM authorization, costs, crash-safe checkpoint storage |
| linux | Local | [Process/socket lab](./linux.html#process-socket-lab): follow the container command in the guide | Startup exit, listening state, 503 and recovery | Actual systemd unit behavior |
| docker | Local | [Volume replacement](./docker.html#volume-replacement-lab): `./examples/docker-volume-replacement/verify.ps1`; [backup and restore](./docker.html#volume-restore-lab): `python -B examples/docker-volume-restore.py` | Non-root runtime and preserved volume; digest match and checksum rejection before extraction | Live database consistency, remote backups, permissions and production recovery timing |
| frontend-system-design | Local | [Bounded feed](./frontend-system-design.html#bounded-feed-lab): `node --test examples/bounded-feed.test.mjs`, then browser drill | Bounded element count and keyboard paging | Field INP, server cursor correctness |
| backend-system-design | Local | [Outbox replay](./backend-system-design.html#outbox-replay-lab): `python -B examples/outbox_replay_lab.py` | Crash points, restart and resulting projection | Durable broker and relay concurrency |
| redis | Local | [Cache fallback](./redis.html#cache-fallback-lab): `python -B examples/redis-cache-fallback.py` | Eviction, refill and outage fallback; [single-flight lab](./redis.html#cache-singleflight-lab) proves 16 versus 1 in-process; [cross-worker lease](./redis.html#redis-lease-lab) proves 6 versus 1 on real single-node Redis, timeout and stale owner rejection | Cross-host network, real origin load, replicated failover |
| kafka | Hidden | No dedicated execution entry here | Record requirements without changing visibility | Broker replay, rebalancing and schema evolution |
| multitenant-saas | Local | [Tenant data policy](./multitenant-saas.html#lab): `python examples/verify_tenant_policy.py` with PostgreSQL binaries | Tenant context and isolation in a real temporary database | Cross-layer API, cache, exports and worker boundaries |
| web-platform-foundations | Local | [Progressive POST](./web-platform-foundations.html#progressive-post): pinned Chrome verifier in the guide | Native validation and 303 then GET in Chrome; [durable replay](./web-platform-foundations.html#durable-form-replay) tests a lost response, listener restart, conflicting reuse and concurrent duplicates | Distributed idempotency, production authentication/CSRF, cross-browser and manual accessibility checks |
| cicd-infrastructure | Local | [Artifact recovery](./cicd-infrastructure.html#artifact-recovery): `node --test examples/release-artifact-lab.test.mjs examples/release-gate.test.mjs` | Digest, rejected promotion, rollback and schema block | Registry provenance and deployment identity |
| kubernetes-orchestration | Local | [Rollout](./kubernetes-orchestration.html#live-rollout): run the PowerShell verifier with the local prerequisites in the guide | Real disposable cluster rollout/readiness contrast | Managed cluster and production networking |
| observability-sre | Local | [Real Prometheus drill](./observability-sre.html#prometheus-alert-lab) and [Alertmanager delivery](./observability-sre.html#alertmanager-delivery), with pinned setup | Pending, firing and recovery from scraped HTTP counters; grouped, deduplicated and resolved local webhooks; [end-to-end alerting](./observability-sre.html#end-to-end-alerting) verifies healthy, pending, firing and resolved through both stages | Hosted routing, failed scrapes, delivery retries, secret/TLS handling and HA |
| application-security-privacy | Local | [Telemetry lifecycle](./application-security-privacy.html#telemetry-lifecycle): `python -B -m unittest discover -s examples -p test_privacy_telemetry.py` | Exact field projection, privacy boundaries, and bounded SQLite retention | Authentication, live logging, backup retention, and physical erasure |
| git-team-workflows | Local | [Git workshop](./git-team-workflows.html): `python -B examples/git-team-workflow.py` | Conflict and restored state in temporary repo | Actual organization policy and branch protection |
| postgresql-booking | Local | [Reservation transactions](./postgresql-booking.html): `python -B examples/postgresql-booking.py` with PostgreSQL 17 binaries | Real collision, query and restore; [rolling schema lab](./postgresql-booking.html#expand-contract) tests mixed-version writes and contraction; [PITR drill](./postgresql-booking.html#point-in-time-recovery) replays real WAL to a named target | Managed backups, production locks and multi-region recovery |
| python-backend-foundations | Local | [Incident event tests](./python-backend-foundations.html): `python -B -m unittest discover -s examples -p test_python_incident_events.py` | Deterministic results and malformed input | Hosted collection and telemetry pipeline |
| aws-devops-track | Local | [Cross-course incident lab](./aws-devops-track.html#release-incident): run both `node examples/release-incident-capstone.mjs rollback` and `node examples/release-incident-capstone.mjs schema-block` | Exact digest, retry decision, recovery or no-recovery trace | Hosted restore, user recovery and production MTTR |

## Copy into your study log

Use one entry per reproduced exercise. Check off local work independently; leave anything manual or hosted explicitly not run.

```text
Course / exercise owner:
Commit SHA / date / runtime versions:
[ ] Ran the documented command on synthetic data.
[ ] Recorded expected result, observed result and one failure case.
[ ] Explained which layer produced the evidence and one claim it does not support.
[ ] Repeated after a fix or shared steps with another learner.
Manual/browser/device evidence: not run / result and target
Authorized hosted evidence: not run / result and target
Next experiment (owner/date):
```
