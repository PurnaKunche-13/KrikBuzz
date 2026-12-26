**Current verification** — Read [FINAL_COMPLIANCE_REPORT.md](FINAL_COMPLIANCE_REPORT.md) and evidence/ first. Older verification notes describe the previous release.

# Krikbuzz Live v0.20.0 — evaluator-focused release

A mobile-first cricket match centre, built from the v0.19.0 player update. The original evaluator problem statement is the priority. See [the compliance report](docs/COMPLIANCE.md) for the exact verification boundary. **This is not a certified million-user or production-latency release.**

## Quick start (new, isolated local database)

Requires Docker Desktop or Docker Engine + Compose, and Node 22+ for tests. Start Docker, copy .env.example to .env (Windows: setup.bat), set a random 32+ character AUTH_JWT_SECRET. Optional: configure AUTH_ADMIN_EMAIL and AUTH_ADMIN_PASSWORD (12+ characters), AI_API_KEY, AI_API_URL, AI_MODEL and VAPID credentials. Run:

```sh
docker compose -f compose.evaluation.yaml up -d --build --wait
```

Windows: `run-evaluation.bat`. Open http://localhost:8080. This stack provides **two API gateways, a separate simulator/AI/notification worker, PostgreSQL, Redis, a frontend and Nginx**. Direct API replica ports: 4001 and 4002 (loopback only). It uses an isolated test database, never your existing Supabase database. Keep the compose file's local-only DB password out of public deployments. Stop with `docker compose -f compose.evaluation.yaml down` (do not use -v unless you intentionally want to destroy this test DB).

For an existing Supabase database: `setup.bat` creates a configuration template; edit DATABASE_URL, AUTH_JWT_SECRET and provider credentials; run `run-app.bat` or `docker compose up -d --build --wait`. The existing migration history is preserved; the new migration adds a nullable settlement marker, indexes and an AI job table. Back up your database before deploying. Never use `prisma migrate reset` on existing data.

## Render single-service

See [START-HERE.md](START-HERE.md). Existing credentials and database must be preserved. The always-live simulated match appears independently of CRICKET_DATA_MODE. Set mode demo for the evaluator; real optionally exposes licensed Sportmonks fixtures without hiding demo. Local Redis in the single Docker container is suitable for one replica only. For multiple gateway replicas use shared Redis and a separate worker. Free tier can sleep/restart and cannot guarantee uninterrupted scores or latency.

## Core contracts

All endpoints use JSON. Protected requests require `Authorization: Bearer <token>`. Demo uses two-over innings, strictly ascending sequence numbers across cycles, no legal-ball increments for wides or no-balls.

| Method | Path | Body / response |
|---|---|---|
| GET | /api/health | status: ok (plus build metadata) |
| GET | /api/clock | serverTime in epoch milliseconds, for test calibration |
| POST | /api/auth/signup | email, password, name → token, user |
| POST | /api/auth/login | email, password → token, user |
| GET | /api/matches | Array including exact id demo |
| GET | /api/matches/demo/balls?since=0 | balls array; all seq > cursor ordered |
| GET | /api/matches/demo/predictions | current market and personal predictions |
| POST | /api/matches/demo/predictions | innings, over, bucket |
| GET | /api/matches/demo/leaderboard | ranked match points |
| GET | /api/matches/demo/chat | recent match messages |
| POST | /api/matches/demo/chat | text |
| POST | /api/matches/demo/ask | question → answer, source |
| GET | /api/matches/demo/innings-summary | highlights, source |
| POST | /api/matches/demo/simulate | admin token only; force one demo delivery |

Example request: `{"innings":1,"over":2,"bucket":"6-10"}`. Overs are one-based; legacy over=0 aliases the first over. Market target comes from GET predictions. A prediction is immutable. Exact=10, adjacent=3, otherwise=0; match ranks use these points, not redeemable store points. During over 1 a pick for over 2 can be submitted. Before the first delivery of a target over, its persisted scheduled deadline is checked inside a locked transaction. A nonexistent over due to an early chase is voided.

Native WebSocket: `ws://localhost:8080/ws?matchId=demo&since=0`. Each ball has type=ball, seq, matchId, innings, outcome, score, runs, wickets, overs, runRate, createdAt. Keep the **last applied contiguous seq**, reconnect with it. The native hub joins the room before reading the database, buffers new events, replays ordered pages and drains the buffer; duplicate seqs are ignored. Non-ball messages include chat, leaderboard_updated, commentary and innings_summary. REST replay is a recovery path. Browser score cache contains public data only.

## AI and safety

Set AI_API_KEY, AI_API_URL (an OpenAI-compatible chat-completions endpoint such as Groq, OpenRouter, Gemini OpenAI compatibility) and AI_MODEL. Chat uses local obvious-abuse rejection then LLM moderation; missing/failed provider returns 503, abuse 422, rate limit 429. No unmoderated message is persisted. Q&A retrieves stored scorecards, uses AI for constrained intent classification and computes numbers in backend code. Unsupported/missing facts refused; deterministic fallback is explicitly labelled. Commentary and summary use model selection of verified factual lines, never unaudited free-form numeric output. Durable jobs are derived from persisted deliveries, leased, retried with backoff and deduplicated. Model availability/cost/throughput are external constraints. Real provider write corrections and verified real innings-end semantics depend on the provider.

## Tests

```sh
npm ci
npm run build
npm test
npm run test:web
npm run test:deployment
npm run test:demo-ui
npm run test:contract
npm run test:combined
npm run test:live -- http://localhost:8080
npm run test:live -- http://localhost:4001 http://localhost:4002
```

The contract test uses real HTTP and 50 native WS connections across two separate hubs with DB/broker doubles. The final two commands test real infrastructure (not doubles); they measure event creation to receipt and account for clock offset/uncertainty. Do not report them passed until executed on the intended environment. See [COMPLIANCE.md](docs/COMPLIANCE.md) for exact results, feature limitations and rollout checklist.

## Previously added functionality

Legacy store, social, club, quiz, Dream XI, Google login and admin source remain, but the evaluator demo uses a single mandatory over-prediction interface. Optional demo simulation fixtures are disabled by default; set KB_EXTRA_SIMULATORS=true only if needed. Legacy next-ball/store-credit predictions are rejected for demo, whose leaderboard is separate. Historical documentation is in docs/README-v0.19.0.md and docs/START-HERE-v0.19.0.md; use this README for current deployment guidance.

See [Render recovery candidate](RENDER-RECOVERY.md) for stable JWT configuration and the extended benchmark.
