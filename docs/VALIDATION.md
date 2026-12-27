# v0.2.0 validation
The user explicitly requested additional features without testing. Therefore this update was packaged as source code only. No new compilation, unit test, runtime, Windows launch, integration, mobile-device, provider, browser or load test was performed. Previous v0.1 builds and four unit tests do not validate this release. No claim of guaranteed startup, full feature correctness, one-million concurrent users or sub-second delivery is made. Fresh environment install and database migrations are required. AI and push credentials are optional but needed for corresponding connected capabilities.

## v0.3
Prisma client generation and NestJS TypeScript build passed. Next.js production build/type checking passed. No unit/integration tests or live API calls with a real provider token were run. No Docker/Windows startup verification or load test. Provider field mapping is based on public documentation and remains to be exercised using an authorized Sportmonks cricket token. The user must configure their own token; a successful build does not confirm actual provider account entitlements or successful live data ingestion.

## v0.4
Prisma client generation, NestJS TypeScript compilation and Next.js production build/type checking passed. No unit, runtime, Google OAuth, Supabase migration, Sportmonks, Docker/Windows, mobile or load tests were run. Compile success is not proof of end-to-end operation. Configure real credentials before use.

## v0.5
Backend and frontend builds passed; three focused synthetic scorecard unit checks passed. No live provider credentials, runtime Docker, browser, Windows or scalability validation. No fake score fixture is exposed by the application.

## v0.6
API and Next.js production builds passed. All 11 backend unit tests passed (synthetic input only). No real API token, native mobile, device/browser visual test, Docker/Windows runtime or load tests performed. Real data and partnership coverage remain provider-dependent.

## v0.7
Frontend and backend compilation passed. All 15 backend unit tests passed, including 4 mocked authorization cases. No real Google/Supabase credentials, browser interaction, actual OAuth timing or Windows deployment tests were performed. Auth responsiveness is optimized but not benchmarked end to end.

## v0.8
Prisma generation and backend build passed. Backend and frontend TypeScript checks passed. All 17 backend unit tests and both new frontend score-merge tests passed using synthetic test fixtures only. No real Google/SerpApi, Sportmonks, Supabase or user credentials were exercised, and no Windows/Docker launch, real-match timing, mobile-device, Redis integration or production audience load benchmark was executed. Do not infer sub-second live data freshness from unit test results.

## v0.9
Prisma generation and NestJS production TypeScript build passed. Next.js production build, including TypeScript checks and static page generation, passed. All 23 backend unit tests and all 5 frontend unit tests passed using synthetic/mock data. These include administrator email/UUID authorization, rejection of non-Google accounts, product validation, stale inventory edit rejection, both-team summary and missing-score handling. No real Supabase account, live cricket feed, Google OAuth, Windows helper execution, Docker runtime, migration against a live database, user device visual inspection or load/latency benchmark was performed. End-to-end admin access requires applying the migration and configuring the owner's real authorized account.

## v0.10
API TypeScript compilation and Next production build passed. 25 API tests and 6 web tests passed. Local gateway benchmark using 100 connected clients and 20 synthetic updates delivered 2000/2000. Median 14.75 ms, p95 44.33 ms, p99 67.95 ms, maximum 74.46 ms. This was gateway emit to Node client receipt on the same machine. It excludes provider publication, HTTP ingestion, Redis, PostgreSQL, internet transport and UI paint. No live credentials, real feed comparison test, Docker deployment, mobile or million-user validation was available. The push workflow was unit tested with mocked publication and persistence.

## v0.11
API TypeScript and Next.js production builds passed. 27 backend and 7 web unit tests passed. Synthetic delayed-detail test verified that a later headline is distributed while the first full request is unresolved. The local Socket.IO gateway benchmark delivered 2000/2000 frames across 100 clients, p95 20.13 ms, maximum 27.77 ms. No vendor response time, Redis, database, mobile network or rendering was included in this benchmark. No Windows script execution, live vendor credentials, scale test or direct Cricbuzz comparison was available.

## v0.12.0 Render staging release

- The Blueprint passed local validation against https://render.com/schema/render.yaml.json and shell syntax checks. The referenced service types and variable names were cross-checked.
- Clean npm ci with dev dependencies and production API compilation succeeded. Prisma validated the schema. All six migrations applied to local PostgreSQL, and a second deploy found no pending migrations.
- The Next.js production build used test public environment values. The production web start command served /, /admin and /auth/callback with HTTP 200 on a custom PORT. The test API host appeared in the compiled browser bundles.
- 31 server and 7 web tests passed. A local worker, Redis, PostgreSQL and two API processes ran with synthetic provider responses injected outside the application. The same score message arrived on both API instances. A new connection retrieved a snapshot and a later message. This check uncovered a startup race which was fixed by waiting for Redis readiness.
- Running node tests/fanout.cjs 500 on loopback delivered 10,000 of 10,000 synthetic messages in order. The observed p50 was 19.82 ms, p95 47.31 ms, p99 96.97 ms and maximum 100.71 ms. This short single-process benchmark bypasses the provider, database, Redis, remote networks and screen rendering.
- No Render deployment, real Supabase account, Google OAuth exchange, paid feed, public internet latency, full match, failover, production throughput or million-client test was performed. Use the staging checks and capacity gates in RENDER.md.

## v0.13.0

Production web and API builds succeeded. 34 API and 9 web tests passed. A local run used PostgreSQL, Redis, Next.js, NestJS and test HTTP responses for Supabase identity and chat completions. Checks passed for profile defaults and persistence, reminder creation/list/deletion, upcoming match lookup, AI response parsing, admin overview, fan denial, product creation, editing, storefront price and announcement visibility. Tests covered AI limits, malformed JSON and provider failures. Real OAuth, provider availability, native clients, Windows Docker, hosted Render and browser interactions remain unverified.

## v0.13.2 trial API

All three deployment files passed local validation against Render's published schema. The NestJS build, 35 server tests and 11 web tests passed. The single-instance combined role was exercised with local PostgreSQL, Redis and simulated provider responses. Health, public website CORS, fixtures, latest snapshot and WebSocket update checks passed. Render provisioning, real provider access, real credentials and production traffic were not tested. The frontend version label and service worker cache version changed without a fresh frontend production build.

## v0.14.0 single-site deployment

The production Next.js and NestJS builds, 35 API tests and 11 web tests passed. A temporary PostgreSQL database took the migrations, and the launcher started local Redis, the API, feed jobs and Next.js on one public listener. A cold start exposed a Redis readiness race. The launcher now waits for PONG before starting the application. The repeat run passed.

A 390-pixel Chromium viewport showed the score and connected WebSocket status with no page errors or failed HTTP responses in the sampled match screen. The admin sign-in page loaded. The read-only site check passed, including rejoining a match. Local requests also exercised test identity, profile updates, notifications, reminders, predictions history, community posting, AI response handling, fan denial, admin catalogue writes, fixed prices, and publishing a platform update. No test credentials or fixtures are included in the runtime.

Local transport benchmark with 300 loopback clients and 20 synthetic updates received all 6,000 messages. p50 was 77.42 ms, p95 234.01 ms, p99 255.15 ms, maximum 384.36 ms. This covers socket delivery only. Feed polling, database access, Render, Internet links, cold starts, browser rendering and high concurrency are separate variables.

Limitations include simulated upstream cricket, AI and identity responses. The production launcher was run directly with Node 24 and temporary services. The Docker image itself, the Node 22 image runtime, Render deployment, actual provider quotas, live OAuth, device push, AI billing and Windows installation were not verified. This does not cover every endpoint, edge case or workload. Run tests/site-check.mjs and the authenticated checks in START-HERE.md on the deployed site.

## v0.14.1 deployment recovery (24 December 2026)

- The currently deployed v0.13.1 website at krikbuzz-yidd.onrender.com returned 200 for the website and admin page but 404 for /api/health, /api/cricket-data/status, /api/matches and /api/auth/me. Its HTML advertised an empty API address. The old krikbuzz-1n1v.onrender.com host also returned 404.
- The default Blueprint now points to one free combined Docker service. The previous paid split deployment remains available as render-split.yaml. Existing services should change runtime in Render Settings to retain their current URL.
- Two dependency-free deployment-check tests passed against simulated healthy and frontend-only services. Shell and service worker syntax checks passed. Actual deployment preflight failed against the old build as expected.
- Initial npm ci failed when Prisma’s engine download connection reset. A cached dependency installation followed by Prisma generation succeeded. The API compiled, the Next.js production build completed, all 35 API and 11 web tests passed, and frontend type checking passed.
- The combined-routing smoke test served the built frontend, admin, OAuth callback, /health and /api/health through the actual single-port Nest/Next routing with a stub health controller. This test does not connect to the real database or provider. Live-provider, Google sign-in, database, and authenticated feature verification require the real deployment credentials. No production changes were made.

## v0.14.2 provider recovery (24 December 2026)

Read-only production audit of v0.14.1 at krikbuzz-yidd.onrender.com:
- Combined health API, website, admin page, Google OAuth callback page, public matches, selected match and delivery history, leaderboard, reward catalog, platform update, quiz, community posts and commentary responded successfully.
- Authentication-protected account, predictions, admin and notification routes rejected anonymous requests with 401.
- 52 stored fixtures were returned; five showed LIVE even though their official provider state was NS (not started). The live provider reported HTTP 400. Fixture ingestion had succeeded, and the last successful live sync was stale.
- Engine.IO HTTP polling handshake and a Socket.IO watch acknowledgement succeeded on the live site. A direct WebSocket connection from this test environment timed out, so WebSocket-first clients now try HTTP polling before using existing REST recovery.
- v0.14.2 tests simulate 400 fallback, empty live results, subscription/authentication errors, quota backoff, pagination limits, not-started status, detail recovery, and schedule health persistence. The real provider account is hosted in Render; its credentials are not available in this workspace. No production secrets or data were changed.
- Final local validation passed: 46 backend tests, 11 web tests, 3 deployment preflight tests, production Nest/Prisma and Next builds, combined routing smoke test, and startup/service-worker syntax checks. Live credential and authenticated writes were not exercised, and production was not redeployed from this workspace.

## v0.19.2 hybrid match-centre verification
- Installed locked workspace dependencies; generated Prisma Client and passed
  NestJS TypeScript production build. Next.js production compilation and direct
  frontend TypeScript checks passed on Node 24.24.0. Original Prisma schema and
  all migration files are byte-for-byte unchanged from v0.19.1.
- All 99 existing API unit tests passed after adapting the configuration test
  for intentional provider-token-optional startup. All 22 web unit tests passed.
- 17 dependency-independent checks passed (10 database-startup, 3 deployment,
  4 new hybrid simulation/selection cases). The hybrid tests reconcile 1,000
  generated deliveries, player totals, over reports, innings rollover and
  next-over targeting.
- Contract HTTP integration with PostgreSQL/Redis doubles passed: auth, RBAC,
  next-over locking, points settlement, chat/moderation, grounded match Q&A,
  ordered replay and 50 localhost WebSocket clients. Observed maximum local
  publish-to-client 127 ms in that test; excludes production data ingestion,
  actual DB/Redis, internet transit and rendering.
- Hybrid API controller checks with database doubles passed for real-mode
  demo visibility, duplicate/stale-game rejection, real-live market gating
  and upcoming-match fallback.
- Static render check passed: fallback home, existing sidebar, named player
  scorecard, reports, over prediction panel and read-only chat.
- No existing source files removed. Feature tracker retains all 42 approved
  entries plus reward store. The prior feature-level limitations still apply.
- No actual Supabase credentials or Render deployment were accessed. No
  official feed, Google OAuth session, real delivery timing, cross-replica
  persistence, physical mobile device or million-user load test was performed.
  Build and mocked integration checks do not establish a production SLA.

## v0.19.3 administrator sign-in
- Prisma client generation, NestJS production TypeScript build, Next.js optimized compilation and frontend type checking passed on Node 24. The existing schema and migration files are byte-for-byte unchanged.
- 8 authentication unit tests passed, including valid email/password admin, rejection of fan credentials in admin-only mode, suspended accounts, and existing Google identity/allowlist rules.
- Admin sign-in render check passed: both login options, busy controls, no admin signup, and unchanged fan registration. Modified TypeScript, TSX, JS and CSS passed Prettier.
- Existing HTTP contract integration with database/Redis doubles passed, including administrator email login, fan rejection in admin-only mode, normal fan login, protected simulation route, ordered replay, 50 localhost WebSocket clients and chat. Hybrid API, match-selection/score tests (1,000 simulated deliveries), navigation/render checks and 3 deployment-check tests also passed.
- No existing source file was removed. The separate test-account SQL is not included and no test credentials or secret values are shipped in the application.
- Real Google OAuth, hosted email/password login, production Supabase and deployment require verification with the owner’s own configuration. No production load testing performed.

## v0.19.4 configured local administrator
- 25 focused unit/configuration tests passed: credential provisioning, idempotence, password rotation, old password/session rejection, fan/OAuth/suspended collision handling, missing environment values, Google access checks, and runtime configuration.
- Full Nest HTTP contract with database/Redis doubles passed, including actual login with both original and rotated local admin credentials, invalidation of the old admin token, fan denial, regular fan registration, predictions, chat and ordered replay.
- Admin/fan static sign-in render checks passed (masked password with accessible show button, busy controls, Google login still present). The click behavior is implemented in React, but was not exercised on a real browser or physical device.
- All three deployment diagnostic tests passed. All pre-existing source files and the Prisma schema/migrations are preserved. No actual Supabase/Render account or Google sign-in was accessed or verified.
- Private environment values are not included in the release. Existing pre-v0.19.4 local administrator tokens require a new sign-in.

## v0.19.4 performance evidence addendum (27 Dec 2026)

- Real local Socket.IO clients against the production-compiled Nest LiveGateway: 1k/3k messages (max 294 ms); 20k/60k messages (max 1,528 ms); 100k/1,000,000 messages (max 15,505 ms). All counts were exact. The strict all-receipts-under-one-second gate passed at 1k but failed at 20k and 100k.
- The independent checker recomputed every 100k histogram and percentile and verified connection counts, expected deliveries and source hashes. The 100k aggregate p95 was 11,958 ms with 702,933 receipts at or above 1,000 ms. No packet ordering, duplication or disconnect errors were observed. See [benchmark evidence](LOAD-TEST.md).
- Real HTTP contract and 50-client native WebSocket replay integration were re-run successfully using DB/Redis doubles, including Q&A and moderation. The current app source and database schema/migrations are unchanged from v0.19.4; the addendum contains benchmark tooling and evidence, not a claim of production load improvements.
- The benchmark does not establish the 100k authenticated workload, a real LLM/provider/Redis/Postgres load result, sustained three-second update cadence, one million concurrent users, or hosted end-to-end SLA. No live production systems were load tested.
