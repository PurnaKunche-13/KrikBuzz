# Krikbuzz Live — v0.19.4

Original cricket social networking platform with live scores, AI match intelligence, prediction games, fan communities, and a points-based reward store.

## Performance validation — 100,000 connected spectators

**Verified local transport capacity: 100,000 simultaneous WebSocket connections with all 1,000,000 score deliveries received, without duplicate, gap or disconnect errors. The strict sub-second target at that audience size was NOT met.**

The benchmark exercised the actual compiled NestJS Socket.IO score gateway across ten local gateway processes, using a 1,115–1,117 byte synthetic headline, ten ordered revisions, real TCP/WebSocket connections and server-verified subscriptions. Each client belonged to both the match and score-list rooms; no audience was represented by an in-memory counter.

| Concurrent WebSocket clients | Gateway processes | Score deliveries | P50 | P95 | P99 | Max | All receipts <1s | Evidence |
|---:|---:|---:|---:|---:|---:|---:|:---:|---|
| 1,000 | 1 | 3,000/3,000 | 49 ms | 268 ms | 287 ms | 294 ms | PASS | [JSON](docs/benchmarks/pilot-1000.json) |
| 20,000 | 4 | 60,000/60,000 | 619 ms | 1,286 ms | 1,434 ms | 1,528 ms | NOT MET | [JSON](docs/benchmarks/pilot-20000.json) |
| 100,000 | 10 | 1,000,000/1,000,000 | 1,893 ms | 11,958 ms | 14,816 ms | 15,505 ms | NOT MET | [JSON](docs/benchmarks/score-load-100000.json) |

- **100,000** independent clients at the initial and final barriers (10,000 per gateway).
- **1,000,000 / 1,000,000** exact, in-order score receipts; 0 protocol, ordering, payload or disconnect errors.
- **297,067 (29.71%)** receipts below one second; **702,933** at or above one second. Best of ten rounds: P95 916 ms, maximum 1,078 ms; this is not the aggregate result.
- Local Linux x64 environment reporting 9 available logical CPUs, 9.73 GiB RAM, Node v24.24.0, Python 3.12.16, Socket.IO 4.8.4. At the final barrier, total gateway-process RSS was 6.25 GiB. Test ramp 181.4s, total 236.9s.
- A three-second publication interval was requested; actual successive dispatch intervals ranged from 1.083s to 15.507s. The run therefore does **not** demonstrate sustained three-second cadence at 100k.

**Reproduce and inspect:** [full benchmark methodology](docs/LOAD-TEST.md), [machine-generated 100k results](docs/benchmarks/score-load-100000.json), [raw run transcript](docs/benchmarks/score-load-100000.txt), and [independent histogram/source verification](tests/load/check-score-report.cjs).

```bash
npm ci
npm run build -w @krikbuzz/api
npm run test:score-load -- --clients 1000 --shards 1 --updates 3
# Full-scale local benchmark (dedicated Linux/WSL2 host; sufficient resources):
npm run test:score-load -- --clients 100000 --shards 10 --updates 10 --interval-ms 3000 --batch 512 --timeout-ms 900000 --out docs/benchmarks/score-load-100000-reproduction.json
npm run check:score-load -- --allow-missed-latency
```

The last command independently verifies counts, raw histograms, reported percentile values and source hashes **while explicitly reporting a missed latency target**. Omit the flag for a strict latency gate (nonzero exit on the recorded result). The local benchmark substitutes parent-process IPC for Redis, an isolated match lookup for PostgreSQL, and excludes real provider delay, TLS, internet latency, the browser, authenticated accounts, chat/AI traffic and predictions. It is not a whole-system stress test or a claim that the free Render instance supports this audience.

### Architecture and AI

- **Live score lane:** Sportmonks or trusted feed adapter → normalized score snapshot → atomic Redis cache and publish → horizontally replicated NestJS gateways → match rooms and WebSocket clients.
- **Durable event lane:** PostgreSQL sequences and transactional outbox → Redis distribution → REST/native WebSocket replay on reconnection. The always-running labelled simulator supports offline development and gated fallback.
- **AI match Q&A:** verified match statistics, constrained intent classification and deterministic grounded responses, with an honest fallback when the configured model is unavailable.
- **AI commentary:** immediate fact-based ball line and optional asynchronous model selection from verified commentary candidates.
- **AI chat moderation:** local severe-abuse filtering and configured model classification; blocked messages are not published. Configured provider credentials are needed for external model functions.
- Client subscription fan-out and score processing are separate from AI provider calls. The local HTTP contract tests exercise grounded Q&A, moderation, commentary-related rules, authorization, simulator sequencing and replay, not actual LLM throughput.

The ten local processes are a tested **connection topology**, not a production deployment or sizing recommendation. Dedicated gateway hosts, shared Redis, pool/egress budgeting, multiple-match, reconnect, soak and failover tests are needed for a defensible 100k deployment and sub-second SLO. One-million concurrent users remain an engineering target. See [production architecture](docs/PRODUCTION.md) and [Render scaling guidance](docs/RENDER.md).

**v0.19.4:** The password visibility toggle is available on fan and admin email forms. Server-side startup creates the configured local administrator or synchronizes the password for an existing unsuspended local administrator. See [administrator setup](docs/ADMIN-SETUP.md). No new database migration is needed.

**v0.19.3:** The admin control centre now supports administrator email/password sign-in directly at /admin alongside Google OAuth. Existing account roles and password hashes are preserved; no migration is required.

**v0.19.2:** Hybrid real-cricket and named-player simulator match centre. Automatically selects a fresh real match when available; otherwise the server-run demo with next-over predictions. Read-only preview when the API is unavailable. See [hybrid match centre](docs/HYBRID-MATCH-CENTRE.md).

**Database startup recovery:** See [DATABASE-POOL-RECOVERY](docs/DATABASE-POOL-RECOVERY.md) for Supabase session exhaustion and Render settings.

**Existing Render website** — Follow [START-HERE.md](START-HERE.md) for one Docker service. The split-service options below are alternatives.

Built from the 42-feature master brief. This is a development source release with reproducible transport benchmarks.

**v0.19.0:** Database-backed cricket tournament/season/team/player catalogue, historical squad memberships, six cricket management admin sections, published Dream XI events, validated submissions and redeemable practice-point awards. Includes 34 initial tournaments and an additive Prisma migration. See [Cricket management setup](docs/CRICKET-MANAGEMENT.md).

**v0.18.3:** Responsive nested sidebar with fourteen directly accessible Community and Fan Zone features. Desktop fixed sidebar, tablets and phones use the same scrollable drawer. Includes v0.18.2 Render build recovery and source consistency checks. See [navigation guide](docs/SIDEBAR.md).

**v0.18.1:** Dedicated club, friend-room and global chat screens with real-time conversation updates, older message history and single-message composer. Separate Quiz questions and Dream XI squads admin sections, including the currently published question. See [chat and quiz update](docs/CHAT-QUIZ.md).

**v0.18.0:** Interactive polls, verified team-specific Dream XI squads, administrator-managed quizzes, paid 20-member fan clubs and immediate community publishing. See [community changes](docs/COMMUNITY-GAMES.md).

**v0.17.0:** Delivery checkout for physical rewards, one atomic practice-point debit, estimated delivery date 10 calendar days after the order (India business timezone), a customer tracking timeline, and administrator shipment updates. Back up the database before applying the additive migration. Older order records remain intact; missing addresses and historical dates are not fabricated. See [reward delivery](docs/REWARD-DELIVERY.md).

**v0.16.2:** One practice-point balance for predictions and product redemption. Real matches only in the public interface; the simulator is retained only in an explicitly configured test environment. Community submissions use provider-compatible moderation; unavailable moderation saves posts privately for administrator review. Includes an additive database migration. Back up the database before deployment. Practice points are free promotional rewards, not cash or wagers. The Sportmonks feed still cannot verify pre-delivery timing; the practice game is not a verified timed contest.

**Evaluator contract:** [docs/EVALUATION.md](docs/EVALUATION.md) contains exact routes, configuration, 50-client tests, status of requirements, and walkthrough explanations. The canonical simulator is accessible in both modes.

## v0.15.10 cricket feed recovery

Fixture discovery and individual fixture polling now retry with supported essential relations when the provider rejects the expanded request. If discovery remains unavailable, authenticated provider responses for existing known fixtures can still refresh their scores; the status API explicitly identifies incomplete discovery. No local or cached score is declared fresh after a failed provider request. See [feed recovery](docs/PROVIDER-RECOVERY-V1510.md).

## v0.15.9 responsive predictions and code formatting

Live-match prediction pickers occupy the right-hand column on laptops and tablets (768px and up). On phones, they appear directly under the score, before the detailed scorecard. Both existing pickers remain available according to their original eligibility rules. Tablet navigation uses a horizontal strip to make room for both columns.

Prettier is pinned in the development dependencies. Run `npm ci`, then `npm run format` to format source or `npm run format:check` to verify it. No database migration or provider configuration change is required by this layout update.

## Deploy on Render

Start with [START-HERE.md](START-HERE.md). The default render.yaml creates one free Docker web service for a new deployment. Existing services should use the dashboard settings in the guide to retain their URL. The paid split architecture is opt-in via render-split.yaml and [the split deployment guide](docs/RENDER.md).


## Quick start (Windows)
1. Install Docker Desktop (Linux containers/WSL2) and start it.
2. Extract the ZIP, open the krikbuzz-live directory and run **setup.bat**. It creates/opens .env; it preserves an existing .env.
3. Follow [Supabase and Google setup](docs/SUPABASE-GOOGLE.md): create the Supabase project, enable Google OAuth, configure callback URLs, and set database URL, project URL, publishable key and authorized administrator email in .env.
4. Set SPORTMONKS_API_TOKEN in .env or use configure-cricket.bat. The default is real data; the clearly labelled fictional simulator runs when there is no fresh real match.
5. Run **run-app.bat**. Docker builds the apps, starts Redis, applies Prisma migrations to Supabase PostgreSQL, starts the API and website and waits for health checks.
6. Fan website: http://localhost:3000. Separate administrator dashboard: http://localhost:3000/admin. API health: http://localhost:4000/health.
7. Sign in with Google. Configure the server admin allowlist with configure-admin.bat or .env. See [admin access and product management](docs/ADMIN-SETUP.md).
8. Run stop-app.bat to stop only local services. Supabase data persists remotely.

For Linux/macOS use ./setup.sh and ./run-app.sh after configuring .env.

## Included
- Next.js frontend, NestJS REST API/Socket.IO, Prisma/Supabase PostgreSQL, Redis.
- Live, upcoming and past real cricket fixtures and details; scorecards, provider status, event replay, commentary, lineup and result when the provider supplies them. 30 days before/after today by default, configurable (1–90 days), subject to API plan, page limit and availability.
- Separate administrator route: add reward items, fixed integer points prices, stock, enable/disable, edit catalogue, manage redemption orders, user/community/prediction controls and audit.
- Points-only reward store with transactional stock and point deduction and stored price at purchase. No cash purchases. Physical fulfillment remains manual.
- The remaining 42 approved areas are retained with differing completion levels. See [feature tracker](docs/FEATURES.md).
- The simulator is explicitly labeled when shown as a fallback without a fresh real match; it never impersonates a real fixture. Real-match practice predictions are available when a coherent delivery feed exists; the legacy timed next-ball market remains closed without trusted provider cutoff signals. See [Live match practice predictions](docs/LIVE-PRACTICE.md). Do not run demo mode against your live rewards database.
- AI and push integrations require their separate credentials. Mobile WebView source is included, not verified native OAuth or store-ready binaries.

## Prediction points and history
See [Practice points and prediction history](docs/PRACTICE-POINTS.md). Live-match practice earnings and deductions now appear in the header, profile and Predictions section, with a zero floor.

## Reward product photo uploads
See [Reward photo upload](docs/REWARD-IMAGE-UPLOAD.md). New product images use 640 × 640 WebP stored through the existing database; no separate bucket or storage key is needed.

## Troubleshooting
- Check Docker is running and ports 3000/4000 are free.
- Logs: docker compose logs --tail=100 api web redis
- DB failure: use the Supabase transaction pooler for runtime and a reachable session/direct URL for migration; preserve the existing schema and credentials.
- Login failure: ensure authorized origins, exact callback URL, enabled Google provider/test account and project publishable key. Rebuild after changing public variables.
- No match data: verify the Sportmonks token, plan, sync status and coverage. Data is not fabricated.
- Admin denial: check ADMIN_EMAILS on the server and restart. Do not share secrets.
- See docs/SUPABASE-GOOGLE.md for upgrading existing data, docs/REAL-DATA.md for provider details, and docs/PRODUCTION.md for unverified scaling targets.

## Development
Node 22+, npm ci, npm run build. For a Dockerless launch supply environment variables to both processes (DATABASE_URL, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, ADMIN_EMAILS, REDIS_URL, SPORTMONKS_API_TOKEN and NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, NEXT_PUBLIC_API_URL). Run npm run db:deploy from the repository root, then npm run start -w @krikbuzz/api and npm run dev -w @krikbuzz/web. Root .env is read by Compose and the API startup loader. Keep credentials private.
Unit test source is included; npm test. The smoke test needs a disposable demo database and an already signed-in fan token (SMOKE_FAN_TOKEN); do not use it with a production database. Production scale and real provider timing are not claimed; see the measured local gateway benchmark above and docs/VALIDATION.md.

One million concurrent users and end-to-end sub-second delivery remain engineering targets. The 100,000-client local transport benchmark verifies connection count and lossless receipt, but misses the full-audience one-second latency gate.

## Scorecard improvements
See [Full real-data scorecard](docs/SCORECARD.md). Existing users can copy their private .env to a fresh extracted directory and run run-app.bat to rebuild. Do not delete your Supabase database.

## Mobile match centre
Select a match to view Scorecard, Overs, Commentary, Partnerships, Squads or Replay. Mobile bottom navigation exposes the existing community, rewards, schedule and more sections. See docs/SCORECARD.md for coverage limitations.

## Authentication responsiveness
See docs/AUTH-PERFORMANCE.md. Existing credentials and database require no migration. Production builds are required to benefit from Next.js route prefetching.

## Faster live score delivery
- Read [v0.15.8 live latency and Render settings](docs/LIVE-LATENCY-V158.md). Change SPORTMONKS_POLL_MS=10000 to 2500 in the existing Render Environment and local .env. Confirm the provider allocation. The active interval is quota-aware; a fallback feed rotates individual live fixtures between discovery scans.

## v0.9: both-team scoreboard and admin control centre
Live and schedule views show both teams, available innings/overs and provider result/status in a responsive two-column layout. Team logos are provider supplied; initials appear if missing. The separate admin route includes Products, Orders, Platform updates and Management. The new migration preserves existing products and redemption history. Stop the old app, back up the database, copy your existing private .env to the new release and run run-app.bat, then configure-admin.bat if required. See docs/ADMIN-SETUP.md.

## v0.10 live delivery
See [score delivery, push configuration and measurement](docs/DELIVERY.md). Live scores now reach the match list as well as the selected game. Recent delivery chips and commentary can arrive before database replay. Default provider polling remains 2.5 seconds. A guaranteed one-second service has not been demonstrated.

## v0.11 score speed
The first request now fetches fixture summaries. Detailed live requests run separately when scores change. See docs/SPEED.md. Windows owners can use configure-live-speed.bat with the actual plan limits before run-app.bat. No new database migration is required for this upgrade from v0.10.

**Preview status:** Read [prediction upgrade limitations](docs/PREDICTIONS-V15.md) before deploying.

See [v0.18.2 Render build recovery](docs/V0.18.2-RENDER-BUILD-FIX.md) for the source-mixing issue.
