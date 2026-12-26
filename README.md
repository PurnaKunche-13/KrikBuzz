# Krikbuzz Live
Mobile-first simulated T20 match centre with Next.js, NestJS, Prisma/PostgreSQL, Redis, native WebSocket and configurable LLM. The active scope is M1–M7, G1–G2 and three bonuses. See FINAL_SUBMISSION_REPORT.md for current verification, ARCHITECTURE.md and AI_USAGE_LOG.md. Public deployment is not verified.

## Setup (runtime commands not verified for this release)
Node 22, npm, Docker, PostgreSQL and Redis. Copy `.env.example` to `.env`, fill private values locally. Runtime DATABASE_URL uses Supabase transaction pooler 6543 with `pgbouncer=true&connection_limit=2&pool_timeout=15&sslmode=require`; DIRECT_URL uses migration-compatible port 5432. Use shared REDIS_URL, stable 32+ character AUTH_JWT_SECRET, WEB_ORIGINS, AI_API_KEY/API_URL/MODEL and moderation configuration, VAPID keys/subject. AUTH_ADMIN_EMAIL/PASSWORD provision an administrator privately. CRICKET_DATA_MODE=demo. PORT is assigned by Render. Optional legacy settings are not required.

```sh
npm ci
npm run db:generate
npm run build
npm test
npm run test:web
node --test tests/focused-scope.test.cjs tests/pooling-config.test.cjs
docker compose up --build
```
Compose runs a separate migration job. For distributed local evaluation use `docker compose -f compose.evaluation.yaml up --build`. Never point evaluation at production. Render uses root Dockerfile, paid always-on service and pre-deploy `sh /app/infra/migrate.sh`; leave KB_RUN_MIGRATIONS unset. Set DATABASE_URL and DIRECT_URL in dashboard, not Git. Existing service settings may need manual updates. Register a dedicated fan through signup; no verified public evaluator credentials are available. Share temporary admin access privately only.

## Required contracts
| Method/path | Request / response |
|---|---|
| GET /api/health | {"status":"ok"} |
| POST /api/auth/signup | {email,password,name} → {token,user} |
| POST /api/auth/login | {email,password} → {token,user} |
| GET /api/matches | match list including demo |
| GET /api/matches/demo/balls?since=0 | {balls:[...]} |
| POST /api/matches/demo/predictions | {innings,over,bucket}; 0-5, 6-10, 11+ |
| GET /api/matches/demo/leaderboard | match rankings |
| POST /api/matches/demo/chat | {text} |
| POST /api/matches/demo/ask | {question} → {answer} |
| POST /api/matches/demo/simulate | admin only |
Protected requests use Authorization: Bearer TOKEN. Native WS `/ws?matchId=demo&since=42` replays after seq 42; ball messages contain type=ball and seq. Current runtime contract verification pending.

## Testing
Static checks passed 5/5. Build failed because Prisma is unavailable. CI workflow attempts build, tests, Docker and full Git history Gitleaks scan. For authorized public benchmark set AUTHORIZED_LOAD_TEST=yes and LIVE_BALLS=300 then `node tests/contract-live.mjs https://YOUR-HOST`. See tests/endurance.cjs, tests/recovery.mjs, tests/stages.mjs and tests/browser.py for additional harnesses. Do not run large load on shared hosting. Current release has no verified benchmark. See final report for all feature statuses and limitations.
