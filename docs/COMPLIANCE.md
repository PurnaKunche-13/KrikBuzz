# Krikbuzz Live v0.20.0 — evaluator compliance report

## Status and scope

This release was refactored from the latest available v0.19.0-player-update source ZIP, not recreated from scratch. The original evaluation problem statement governs the demo match centre. The existing additive migration chain, user records, Google OAuth, real feed integrations, admin and optional features are retained where they do not conflict. The new migration does not delete existing data. The evaluator's points are match leaderboard points, not the legacy redeemable points wallet. Simulator matches are explicitly labelled; the permanent demo cannot be paused via the legacy admin endpoint. Real-match prediction markets are refused without a verified delivery cutoff.

**Acceptance status: implementation candidate — NOT yet fully production-verified.** Local development did not have a running PostgreSQL server, Redis server, Docker engine, live AI credentials, VAPID credentials, a deploy key, or an interactive device/browser test environment. Do not infer production performance from local transport measurements. The original user request includes verification that needs these resources. No public deployment was changed or claimed tested.

## Compliance matrix

| ID | Implementation | Relevant source | Local verification | Outstanding acceptance |
|---|---|---|---|---|
| M1 | Email/password registration and login, salted scrypt, signed expiring bearer token, FAN default, server role guards; Google remains optional | apps/api/src/auth.ts, email-auth.ts; apps/web/app/email-login.tsx, supabase-auth.ts | auth unit tests; Nest HTTP test: duplicate registration, valid/invalid login, forged/expired tokens, 401 and 403, admin simulation | actual PostgreSQL uniqueness and concurrent admin provisioning on deployed stack; OAuth redirects require configured Supabase |
| M2 | Permanent demo in both data modes, state and events persisted, match cycles preserve sequence; legal balls, wickets, extras, batsman/bowler stats, target and result | engine.ts, live.ts, data-mode.ts, contract-rules.ts, Prisma Match/BallEvent | engine and scoreboard unit tests; serialized state resume, extra and partial chase, real HTTP simulator; automatic cadence on doubles | real database restart/recovery and provider correctness; two-over demo intentionally simplified; real provider has incomplete-event limitations |
| M3 | Native /ws, room fan-out, pre-serialized live payload, committed outbox, historical pages + buffering + replay_complete, gap recovery and backpressure | native-hub.ts, live.ts, db.ts, app/demo-centre.tsx | 50 actual native WS clients across two hubs; ordered fan-out/replay on DB/broker doubles; clock-aware deployment test provided | real Redis, DB and production test; interruptions, slow devices, reconnect storm and one million clients not yet measured |
| M4 | Exact three buckets, unique match-cycle/innings/over, immutable entry, server cutoff and match row lock; durable conditional settlement and match leaderboard; early-end voids | match-contract.ts, contract-rules.ts, live.ts, MatchOverPick + EventOutbox; app/demo-centre.tsx | all 9 scoring combinations, concurrent duplicate picks, late wide lock, points and ranking, replayed settlement on doubles | real DB race/restart settlement and end-to-end browser interaction; no unsafe real cutoff inferred |
| M5 | Match chat, persistent rows, per-user 5/10s under DB user-row lock, 429; AI classifier and obvious-abuse prefilter, 422; fail closed 503 | match-contract.ts, contract-ai.ts, db.ts, native-hub.ts, MatchChat | real HTTP with mocked LLM and DB: block, fail closed, 6 concurrent requests, 5 accepted; chat event fan-out | live LLM behavior including Hindi/Telugu/obfuscated abuse, actual cross-replica DB locking |
| M6 | Immediate factual commentary; AI job leasing, retries, persistence, result broadcasts; grounded intent + backend facts and explicit refusal | ai-commentary.ts, contract-ai.ts, match-contract.ts, ContractAIJob migration | mocked-provider classification, hallucinated option rejection, durable job retry/dedup, grounded answer unit/HTTP tests | live LLM throughput and multilingual quality; model selects verified lines rather than unrestricted prose; no provider = pending AI, truthful fallback |
| M7 | Responsive demo centre, one three-option prediction UI, live/reconnecting/offline/stale status, history, leaderboard, chat, Q&A, scorecard, empty/loading states and accessible labels | app/demo-centre.tsx, page.tsx, globals.css, email-login.tsx | Next production build, 22 frontend unit tests, SSR mandatory-section test | interactive mobile/tablet/desktop viewport and keyboard/screen-reader testing not performed; score loading skeleton included; full browser testing pending |
| G1 | Two gateways and independent owner-leased worker with Redis Pub/Sub, DB locks, Nginx load balancing, graceful shutdown and shared persistent state | compose.evaluation.yaml, infra/evaluation-nginx.conf, runtime.ts, live.ts, native-hub.ts | two real native WS hubs with shared doubles; runtime unit tests | start actual Docker cluster and test across distinct gateway ports, worker/Redis/database interruption, actual load balancing |
| G2 | Automatic 3-highlight summary for simulated innings end; durable job, verified candidate lines and AI selection, persisted and broadcast | ai-commentary.ts, contract-ai.ts, match-contract.ts, demo-centre.tsx | mocked LLM retry/completion and 3 highlights | live provider, real-match summary only when reliable verified innings-end events are supported |
| Bonus A | Browser push preferences, VAPID subscription/unsubscription, asynchronous wicket inbox and push, unique event/user dedup, SW notification tag | notifications.ts, FanNotification/FanPushSubscription, features.tsx, public/sw.js | source and build; unique notification key enforced by schema | real HTTPS browser permission, push delivery, restart/crash behavior. The inbox is durable; a failed external push is not guaranteed retried |
| Bonus B | PWA manifest, SW shell, last public score and up to 100 balls cached, explicit stale/offline state, replay after reconnect, no private API caching | public/manifest.webmanifest, sw.js, app/demo-centre.tsx, page.tsx | production build, SSR and source inspection | interactive offline install, cache finish and reconnect on actual mobile browser |
| Bonus C | Browser speech recognition → grounded ask submission, microphone denial/unsupported fallback and typed input | app/demo-centre.tsx, contract-ai.ts | SSR UI button and Q&A tests | real microphone and browser speech service, denied-permission interaction |

## Local testing boundaries

The final test results are recorded in `docs/test-results/`. The test reports are generated from commands run in the development workspace. The native WS contract test uses the production-compiled Nest controller and native WebSocket code with an in-memory transactional DB double and two actual HTTP/WS listeners. Its process-local broker double sends to both hubs. The test uses the same host clock for event creation and receipt; it does not measure just first-to-last-client spread. It does **not** prove real database transactions, actual Redis delivery, a containerized deployment or remote user latency.

The real-infrastructure test `tests/contract-live.mjs` uses the database-clock endpoint to calibrate clock offset and RTT uncertainty, counts missing/duplicates/out-of-order messages, measures ten deliveries to 50 connected clients, reports p50/p95/p99/max and conservative upper latency bounds, and tests reconnect. Run it on an actual deployment. `tests/real-stack.mjs` writes test users and predictions; run on an isolated cluster only with KB_ALLOW_TEST_WRITES=yes. No external service was tested with these scripts during this development run.

### Required test checklist

| Cases | Evidence |
|---|---|
| 1–3 registration/login, invalid/expired bearer, fan admin denial | Local HTTP + unit verified with DB double |
| 4–7 always-live, score, wides/no-balls, innings and cycle | Local HTTP scheduler + engine verified; DB double |
| 8 restart recovery | Serialized engine state tested; actual service+DB stop/start pending |
| 9–12 50 native clients, sub-second, replay, live during replay | Local WS integration with doubles; real deployment pending; live-during-replay scenario simulated |
| 13–17 concurrent duplicate, late, all scoring, duplicate settlement, rankings | Local contract + unit tested with doubles |
| 18–19 rate limit and AI abuse | Local concurrent HTTP and mock AI; live AI and DB locking pending |
| 20–23 commentary per delivery, provider failure, grounded, injection | Unit coverage of durable job and malformed result, fallback and classification; actual provider latency/capacity pending |
| 24 two instances | Two native hubs with broker double; real two-instance Redis stack pending |
| 25 Redis/DB disruptions | Recovery architecture provided; actual failure/recovery test pending |
| 26–29 offline, push, voice, responsive/accessibility | Source/build and SSR only; full browser interactions pending |
| 30 exact HTTP/WS contracts | Local Nest HTTP + native WS integration, health stub; actual health with both data services pending |

## Scaling and reliability explanation for walkthrough

The demo commit acquires a database row lock and reads persisted state, increments sequence, stores BallEvent and EventOutbox, and updates Match in one transaction. It uses a 2.7-second target interval plus a 100-ms scheduler scan. The publication loop is independent of simulation; a Redis failure leaves the outbox pending. The settlement loop uses idempotent conditional updates, and AI/notification tasks are separate asynchronous loops. The native gateway subscribes to Redis, sends only to the event's match room, serializes each live event once and disconnects clients with excessive socket buffers. On reconnect the peer joins before reading the high-water sequence and buffers new live events; historical rows are read in bounded ordered pages, deduplicated and drained. A periodic shared room-head read can recover a lost broker event even without another event arriving. Slow consumers are asked to reconnect with their last applied sequence. The API's REST replay contract returns all missed rows; for very old cursors the response can be large and should be capacity-tested.

At 100,000 fans the first pressure points are TCP/TLS socket memory, outbound network bandwidth, per-message fan-out CPU, simultaneous reconnect replay reads and authenticated prediction/chat bursts, **not** upstream cricket fetching per spectator. At 1,000,000 fans and ~2 KB per ball, one ball every 3s implies roughly 670 MB/s application payload aggregate (about 5.3 Gbit/s), before overhead; exact packet size must be measured. One free Render instance cannot carry this. Shard gateway fleets by match/region, use a managed broker with partitioned match topics, connection pooling and read replicas for public replay, rate-limit and jitter reconnects, cache public match snapshots and rankings, scale AI/notifications separately, use a durable log/outbox with monitoring and retention/archival, and horizontally scale frontends/CDN. Monitor connection counts, buffer sizes, DB/Redis saturation, replay lag, publication age, AI queue age, and p99 end-to-end latency. Conduct load tests in increments before any capacity or SLA claims.

## External release checklist

- Back up production DB, test new migrations on restored staging copy, use configured pooler.
- Run isolated real cluster: compose.evaluation.yaml; verify two distinct gateway ports; execute real-stack and 50-client tests.
- Restart worker with clients connected; verify increasing sequence and no duplicates; stop/restart Redis and DB in disposable staging; verify recovery.
- Supply AI credentials with adequate quota; exercise moderated benign/offensive messages in all supported languages; observe commentary retries and exactly 3 persisted highlights; verify pending notices when provider unavailable.
- Supply VAPID credentials; verify one actual wicket notification per subscribed user, opt-out, permission denial.
- Install PWA on mobile, disconnect and reload, reconnect and verify missed deliveries; try microphone and denied-permission paths; screen-reader and keyboard checks.
- Deploy full archive to Render, check release and health, execute the 50-client test against that URL and preserve the metrics separately from these local results.

## Final measured local result

| Check | Actual result |
|---|---|
| Nest TypeScript + Prisma generation and Next.js production build | Passed |
| Backend unit tests | 102 passed, 0 failed |
| Web unit tests | 22 passed, 0 failed |
| Deployment detector unit tests | 3 passed, 0 failed |
| Legacy regression suites | 8 passed (HTTP and server render) |
| Demo SSR and combined routing | Passed |
| Native WebSocket contract | 50 measured clients on two actual hubs, 8 deliveries each (400 receipts), plus a deliberately disconnected/reconnected client |
| Native local latency | p50 14 ms; p95 25 ms; p99 27 ms; max 29 ms |
| Missed, duplicate, delayed, out-of-order measured messages | 0 (local test doubles; assertions verify order) |
| Legacy Socket.IO transport test | 100 clients, 2,000/2,000 packets, max 192.26 ms; not a native WS or production measurement |
| Docker, actual PostgreSQL/Redis, external provider, real browser and Render deployment | Not executed in this environment |

An earlier overlapping Next build failed because two builds wrote the same .next directory; the subsequent sequential full production build passed. The delivered archive excludes all generated artifacts and dependencies; build from the included lockfile.
