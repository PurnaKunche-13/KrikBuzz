# Krikbuzz Live on Render

## First deployment

This Blueprint provisions three paid Node services and a paid private Redis-compatible Key Value instance in Singapore. Review the cost before applying it. Start in staging using an isolated Supabase project. No laptop or local Docker process needs to stay running after deployment.

1. Extract the ZIP. Commit the **contents** of krikbuzz-live to a private GitHub repository. Check that render-split.yaml, package-lock.json, infra, apps and packages appear at its root. Keep .env and secrets out of Git.
2. Follow [Supabase setup](SUPABASE-GOOGLE.md) to create the private krikbuzz schema and configure Google. Back up existing data. Use the same schema as the earlier app when upgrading. Check migration history first if the existing database was initialized with db push. Resolve drift on a copy before production.
3. In Render, select New → Blueprint and connect the repository. Use render-split.yaml and leave Root Directory empty. The API runs Prisma migrations during pre-deploy. Deploy backward-compatible database changes before worker code that depends on them.
4. Enter the six values below during initial creation. Check service names and plans in the preview. If Render adds a suffix to the web address, correct WEB_ORIGINS after provisioning and redeploy the API. Never allow an origin controlled by someone else. Use https://pending.invalid during initial setup if unsure.
5. In Supabase Auth, set Site URL to your exact HTTPS web origin. Allow https://YOUR-WEB-HOST/auth/callback as a redirect. In Google Cloud, authorize the callback shown by Supabase, typically https://PROJECT.supabase.co/auth/v1/callback. Publish the Google app or add the intended test users.
6. Confirm the API, worker and website deploy successfully. Check the worker logs after migrations. Run the checks below. On later changes, update secrets in the owning Render service, sync the Blueprint, confirm dependent values and rebuild the web service for any public setting change.

| Variable | Service | Value |
|---|---|---|
| DATABASE_URL | API | Supabase transaction pooler on port 6543 with URL-encoded password, existing schema, sslmode=require, pgbouncer=true and connection_limit=3; configure DIRECT_URL on API for migrations using session port 5432 or direct access |
| SUPABASE_URL | API | Project URL beginning with https:// |
| SUPABASE_PUBLISHABLE_KEY | API | Public key beginning with sb_publishable_ |
| ADMIN_EMAILS | API | Comma-separated verified Google addresses |
| WEB_ORIGINS | API | Exact HTTPS website origin without trailing slash, comma-separated for multiple sites |
| SPORTMONKS_API_TOKEN | Feed worker | Server-only token with cricket livescores and fixtures access |

The website builds with the API's external hostname and the two public Supabase values. Never put database, service-role, AI or sports keys into NEXT_PUBLIC variables. API and worker share DATABASE_URL and private REDIS_URL through Render references. Keep one worker and independent API replicas. Leave KB_ROLE unset in local Docker.

## Post-deployment checks

Run from the extracted project root with Node 24. Replace both example hosts.

```sh
npm ci --include=dev
node tests/render-check.mjs https://YOUR-WEB-HOST https://YOUR-API-HOST
```

- Check /health for database and Redis connectivity, then /cricket-data/status for connected, recent lastSuccess and no persistenceError. A missing worker heartbeat degrades status after about 15 seconds. A healthy API can still have a delayed feed.
- Sign in on phone and desktop. Verify the configured administrator can access /admin and an unrelated account cannot. If Google verification metadata is missing, verify the account in Supabase Auth and set ADMIN_USER_IDS on the API to the approved immutable user UUID. See [admin instructions](ADMIN-SETUP.md).
- In staging, add a points product with stock, edit it and check the fan store. Verify fan permissions, stock and ledger after a test redemption. Check both devices on one live fixture and different fixtures. Reconnect after several deliveries and compare sequence history.
- For optional web push, configure VAPID_PUBLIC_KEY on API and worker, with VAPID_PRIVATE_KEY and VAPID_SUBJECT on the worker. Configure AI settings on the API for interactive features and worker for automatic commentary.

## Delivery and limits

The worker polls once for all viewers and publishes the headline over Redis. API replicas forward it to local match rooms and schedule subscribers. Browser connections use WebSocket transport, rejoin after disconnect, retrieve the latest cached headline and repair gaps from PostgreSQL. Public reads share short-lived requests per replica. Detail refreshes are spread over time. Scorecards and historical corrections may arrive later than the headline.

The polling default is 2,500 ms with a request budget of 1,800/hour. A field event can therefore already be seconds old when it reaches Krikbuzz. For lower source delay use a licensed push sender with [the documented format](DELIVERY.md). Set matching PUSH_MATCH_IDS and FEED_PUSH_SECRET on both API and worker, and post to the API only. Listed fixtures skip normal polling. Remove those IDs on both services if the sender fails. Monitor sender timestamps independently. Worker status only measures its own work. Poll tuning belongs on the worker and must stay within the contracted quota.

## Capacity gates before a large match

The default deployment has one API, one web instance and one feed worker. It has no automatic scale-out configured. A million viewers receiving a single 1 KB update in one second require roughly 8 Gbit/s of outbound payload alone. The detail lane adds substantial traffic.

1. Agree on concurrency, file descriptors, bandwidth, connection churn, cost and quotas with Render, Supabase and the data provider. Reserve headroom for rolling deploys. With five Prisma connections per process, budget at least 5 × (peak API processes + worker processes) plus migrations and operational reserve. Check Key Value client count, CPU and memory too.
2. On authorized isolated staging, ramp distributed clients from 1k to 10k, then 50k and beyond only after each stage passes. Include one hot match, multiple matches, login, chat, prediction bursts, scorecards and reconnect storms. Run through a full match and rolling restart. Record per-revision expected versus actual recipients, duplicates, ordering, missed events, recovery time, p50/p95/p99 and maximum backend-receipt-to-device delay. Count late or missing recipients separately. Measure source delay separately using provider timestamps.
3. Pre-scale API instances based on measured sustainable sockets per instance, with spare capacity for one failed replica. Existing sockets stay on their current server until reconnect. CPU autoscaling alone can miss network saturation. Scale the website separately. Stop ramping on delivery gaps, overload, high lag or quota alarms.
4. Before million-user launch, plan dedicated regional socket fleets, partitioned broker capacity, edge caching of public detail reads, distributed rate limits, high availability, redundant ingestion, durable stream recovery and separate queues for notification and prediction work. Test native clients separately. This release still has single-region dependencies, process-local throttling and a single active worker. The Redis lease limits overlap but cannot guarantee exactly-once processing under partitions. Redis Pub/Sub is transient and a crash before persistence can require a provider refresh.
5. Alert on stale provider timestamps, missing worker heartbeat, queue depth, p99, disconnects, database pool waits, Redis errors, memory and HTTP failures. Rehearse restoring backups. Roll back application services to a compatible commit together. Prisma migrations require a separate reviewed recovery plan.

References include [Blueprint fields](https://render.com/docs/blueprint-spec), [WebSockets](https://render.com/docs/websocket), [scaling](https://render.com/docs/scaling) and [Key Value](https://render.com/docs/key-value).

## v0.13 upgrade

Deploy the web and API changes together. Keep your existing database and authentication settings. Google OAuth is used for sign-in. The match screen no longer opens Google scores. Remove obsolete SERPAPI_KEY and GOOGLE_SCORE_* entries if they were configured solely for this feature.

- Next.js forwards admin requests under /kb-api to the configured API. The frontend needs a running Next.js server. Render builds the public address from API_HOST. Set INTERNAL_API_URL on the website only if overriding the upstream with a trusted API origin. Docker Compose sets it to http://api:4000. Never set a public deployment to localhost. Check /health on the API for 502 errors, then check the web service host configuration. A 403 means the server denied access. Verify ADMIN_EMAILS on the API and the authenticated account.
- Set AI_API_KEY on krikbuzz-api for generative answers. Set AI_MODEL to a chat model available to your provider account. If using a custom compatible provider, set AI_API_URL to its trusted full chat completions endpoint. Verify the separate moderation endpoint before enabling a custom key. Use server secrets only. Restart after changing settings. Check provider access for HTTP 401/403 and quota or limits for HTTP 429. Configure the feed worker separately for automatic commentary.
- Ask “next match” to check schedule lookup. It uses the next synced fixture in IST and needs no AI key. Ask “Analyze this match” to check the external service. The AI analyst label indicates provider output. A Scorecard summary label indicates local calculations. The site cannot recover fixtures absent from the data feed.
- In a fresh fan account, open Profile and save preferences. Reload and check saved values. Try scheduling a future reminder and cancelling it. Check the admin dashboard with an approved account. Create a test item in staging, edit its price and check the store.
