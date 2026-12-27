> **v0.16.2 update:** The practice-point balance is now used for product redemption. Public real cricket has no simulator or legacy points display. These historical notes describe earlier releases; the feed still lacks verifiable pre-delivery timing. The current practice game is free, not a verified timed contest or cash wager.

# Krikbuzz Live v0.16.0 — evaluator handoff

This release extends the existing project, not a second application. Real matches remain available through Sportmonks. The synthetic match with the exact ID `demo` is labelled **Always-live demo (simulation)** and exists even in real-data mode. The database migration adds MatchOverPick and MatchChat tables without dropping or resetting existing data. Contract points are non-redeemable match ranking points, independent of older practice points and the reward-store wallet.

## Run the combined website and evaluator contract

Use the existing Render Docker web service. Preserve DATABASE_URL, Google OAuth configuration, Sportmonks token, admin allowlist, Redis settings, and all existing secrets. Back up PostgreSQL. Use the root Dockerfile and no override command. The launcher runs `prisma migrate deploy` before listening. Do not reset the database. Set these additional environment variables on the existing service:
 
| Key | Value |
|---|---|
| AUTH_JWT_SECRET | Unique random secret of at least 32 characters; generate with the Node command below |
| AI_API_KEY | Working key for an OpenAI-compatible chat completion provider |
| AI_API_URL | Provider's chat completions endpoint |
| AI_MODEL | Provider's actual model identifier |
| AI_AUTO_COMMENTARY | true |
| AUTH_ADMIN_EMAIL | Optional dedicated local admin email, different from existing Google accounts |
| AUTH_ADMIN_PASSWORD | Optional strong password, 12–128 characters; synchronized to the dedicated local ADMIN at server startup |

Generate a secret locally with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Copy only the result to Render's private Environment. Never commit credentials. An existing verified Google administrator may call the simulate endpoint using its bearer token; local signup cannot set role. Optional local-admin configuration creates a new account at startup; it refuses a collision with an existing fan or Google identity, and, since v0.19.4, synchronizes the configured password of an existing unsuspended local administrator without altering other records. After successful admin creation, the same credentials may be retained or the bootstrap pair removed together. Email accounts use scrypt and time-limited HMAC-signed bearer tokens, not an OAuth token. Keep the signing secret stable; rotation invalidates local sessions. Local email signups are not email-verified and must not be treated as identity proof; Google admins still require the existing verified identity/allowlist. Account recovery and email confirmation are outside the evaluation contract. 

For an isolated demo-only deployment set CRICKET_DATA_MODE=demo and configure DATABASE_URL, Redis, AUTH_JWT_SECRET and the site origin. Sportmonks and Google credentials are not required for that mode. In the combined service the launcher preserves the mode instead of forcing real. In local Docker mode, edit .env, then run setup.bat and run-app.bat as usual. Existing real-mode credentials remain unchanged. A valid AI key is needed for actual LLM features; do not misrepresent a deterministic fallback as LLM output. 

## Required HTTP and WebSocket contract

All combined routes use /api; split API also accepts /api aliases. JSON body and bearer header are used for protected routes. Existing Socket.IO client APIs are preserved; native WebSocket is a separate compatible public read channel.

| Contract | Implementation |
|---|---|
| GET /api/health | status: ok, release and deployment if DB and Redis healthy |
| POST /api/auth/signup | email, password (8+ characters), name; token and user (FAN) |
| POST /api/auth/login | email, password; token and user; roles FAN/ADMIN |
| GET /api/matches | Array including labelled demo and real fixtures in real mode |
| GET /api/matches/:id/balls?since=0 | {balls:[...]} with seq, score and type; all committed events through request high-water mark, sorted |
| /ws?matchId=demo&since=0 | Native JSON WebSocket, including contiguous ball messages with type: ball and seq; chat events type: chat |
| POST /api/matches/:id/predictions | innings (1-based), over (1-based; 0 is first-over alias), bucket ("0-5", "6-10", "11+") |
| GET /api/matches/:id/predictions | Protected current market and own prediction history |
| GET /api/matches/:id/leaderboard | Public descending match leaderboard (top 100) |
| GET and POST /api/matches/:id/chat | Public recent messages; authenticated post {text}, 422 blocked abuse, 429 limit |
| POST /api/matches/:id/ask | {question}; returns {answer,source}, grounded in stored statistics |
| POST /api/matches/:id/simulate | Admin only, generates one simulator delivery; never edits real fixtures |
| GET /api/matches/:id/innings-summary | Three grounded highlights for latest completed demo innings, plus source |

Game numbers are stored internally so looping games never collide. The demo target cadence is 2.7 seconds between scheduled starts (200ms scheduler). Legal deliveries increment overs; wides/no-balls increase runs/extras but not legal-ball count. The first physical delivery, including a wide/no-ball, closes the over. In a transaction the server locks its Match row, checks innings/over and server deadline, then inserts a unique per-user/game/innings/over record. At completion, three bulk updates settle exact=10, adjacent=3, otherwise=0. If an innings ends in a partial over, actual runs in that completed partial over settle the pick. Real predictions stay unavailable on this contract unless a reliable verified cutoff is supplied (no late or fake entries).

## Required and optional feature status

- M1: implemented, authenticated signup/login, fan/admin guard and Google preserved. Actual email verification not included.
- M2: implemented, database sequenced balls, legal overs and run rate; demo sequence monotonic across innings and games.
- M3: implemented native WS and existing Socket.IO. Local HTTP+50 WebSocket test passes using isolated database and Redis doubles; hosted 50-client benchmark not yet verified.
- M4: implemented exact three buckets, 10/3/0 scoring, unique entries, transaction locking, match-specific history and ranking.
- M5: implemented match chat, rate limited to five accepted messages per ten seconds across matches, atomic server transaction. Local severe-abuse filter blocks common abuse; configured LLM classifier handles broader abuse; provider failures fail closed (503), blocked messages 422. Provider moderation has not been tested against a real key.
- M6: immediate deterministic ball commentary from delivery facts; configured LLM asynchronously selects a verified one-line candidate. The Q&A LLM selects an intent from an allowlist, while server templates compute stats from stored rows; unsupported queries are refused. No external LLM call has been verified here. Without a key, labelled deterministic commentary and Q&A still work. The asynchronous commentary worker retries recent missing lines; actual AI throughput and provider quota may lag or prevent AI commentary.
- M7: responsive mobile UI, sign-in, over predictions, chart-free leaderboard, chat, Q&A, loading/error/empty states and form labels. Build passed, full accessibility audit and physical-device/browser testing pending.
- G1: existing Redis pub/sub distributes to Socket.IO rooms and each native WS hub; split worker/API architecture supported. Two real production replicas have not been benchmarked.
- G2: three factual innings highlights, optionally ordered by LLM, fetched when innings end; real verified innings-end detection not included in this endpoint.
- Bonus: pre-existing PWA cached scorecards and browser push configuration; wicket push works when browser allows it and VAPID configuration is set (demo push in demo mode). Voice question uses browser SpeechRecognition when available. External services, mobile push, and microphone permissions need deployment testing.

## Local and deployed verification

From the source root with Node 22+:
 
    npm ci
    npm run build
    npm test
    npm run test:contract
    npm run test:deployment
    node --import tsx --test apps/web/app/*.test.ts

The isolated contract integration exercises production-built Nest routes, real scrypt/token authentication, simulator and settlement transaction logic, and 50 actual WebSocket connections over localhost. PostgreSQL and Redis are substituted by in-memory test doubles. It is not a database/concurrency or hosted benchmark.

After deploying, run the read-only external check:

    node tests/contract-live.mjs https://YOUR-SERVICE.onrender.com

This opens 50 sockets, checks common events, tests replay and prints fan-out spread and approximate event age. It may fail on free-tier cold-start or capacity issues. Check actual server-to-browser latency from an independent network and compare event creation timestamps with synchronized clocks. Test actual AI, OAuth, image upload, database migrations and VAPID separately on staging. Do not claim the deployed test passed until you run it.

## Walkthrough

**Reconnect:** the native hub registers the peer in its match room before loading replay. While storage is read, arriving pub/sub balls are buffered by sequence. Ordered batches start at since+1. Only the next expected sequence is emitted; duplicates are ignored. When replay reaches the current head, queued events are drained, and gaps trigger another storage replay. A periodic per-room head check detects a missed final event. Slow peers with bounded buffers are disconnected and may reconnect with their last received sequence. Redis transports events, but the PostgreSQL BallEvent table is the durable history; demo score, delivery and outbox are committed together.

**Why AI cannot invent a score:** the language model cannot write arbitrary factual output on these contract routes. It may classify a question, select one of two server-built commentary lines, or order three stored-statistic highlights. The server validates returned choices, computes numbers from actual scorecards and rejects missing data. Model unavailability is explicitly identified by deterministic fallback/source labels or a retryable moderation error. Existing general community AI features have their older behavior and are not part of this strict contract.

**100,000 fans:** raw connection count, TLS/WebSocket memory, serialization and egress, DB pool during reconnect storms, Redis pub/sub throughput and hosted instance limits break first. Use multiple API nodes with a shared Redis and a leased ingester, CDN/HTTP caches, batched replay, per-room coalescing and backpressure, autoscaling and high-capacity database pooling. Current combined free-tier service is one node. The later v0.19.4 local Socket.IO transport benchmark connected 100,000 real clients across ten local gateway processes and delivered 1,000,000/1,000,000 frames; the one-second latency gate failed (P95 11,958 ms). See [local load evidence](LOAD-TEST.md). The earlier 50-client native replay test and the 100k score-gateway test have different scopes. Large-audience real feed SLA still requires dedicated production-like load and chaos testing. No million-user or provider-to-fan sub-second guarantee.

**Live score limitations:** official upstream provider publication delay is independent of the local simulator. Keep the quota-aware Sportmonks polling settings from prior releases. This release never fetches or scrapes Cricbuzz scores.
