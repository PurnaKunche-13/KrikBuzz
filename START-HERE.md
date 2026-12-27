# Update the existing Render website to v0.19.4

**If startup logs contain EMAXCONNSESSION, first follow [the database-pool recovery guide](docs/DATABASE-POOL-RECOVERY.md).** This release retains the player-photo/filter update and the v0.19.1 migration connection recovery. It retains the automatic simulated match fallback and real third-ball predictions, and adds both sign-in methods directly on the administrator page. No schema change was introduced.

The v0.14.1 deployment at https://krikbuzz-yidd.onrender.com is now serving the combined website and API. On 24 December 2026, /api/health returned OK, the match list held 52 real fixtures, and protected APIs returned 401 for unauthenticated requests. The dedicated Sportmonks livescores endpoint returned HTTP 400, with five stored fixtures incorrectly marked LIVE despite provider status NS.

v0.19.0 adds database-backed cricket management and Dream XI events ([setup](docs/CRICKET-MANAGEMENT.md)); v0.18.3 adds the shared sidebar/drawer and preserves the v0.18.2 build-recovery safeguards; v0.18.1 adds dedicated chat and quiz administration ([details](docs/CHAT-QUIZ.md)). v0.18.0 adds community games and clubs ([details](docs/COMMUNITY-GAMES.md)). v0.17.0 adds recipient details, 10-day estimated delivery, and shipment tracking. The new additive migration preserves historical orders. v0.16.2 unifies practice points and reward redemption, hides the simulator and legacy prediction grids from the public UI, and adds community moderation review. The additive migration preserves existing community entries, practice history and orders. Back up your database first; do not reset it. The new cricket catalogue migration is additive; the combined startup executes prisma migrate deploy. Keep CRICKET_DATA_MODE=real. Existing legacy points are not converted or credited a second time.

v0.15.9 moves prediction pickers to the right on laptops and tablets and directly below the score on phones. It also adds a pinned Prettier formatter. No new migration or environment variable is required.

v0.15.8 improves the live feed refresh and the two-team scoreboard. Known batting and bowling roles replace missing-score text during live play. If the dedicated livescores endpoint is unavailable, already-known active fixtures are polled individually between quota-aware discovery scans. The previous practice-point, history and product-image fixes remain included. No new database migration is required by this speed update. See [v0.15.8 live latency](docs/LIVE-LATENCY-V158.md).

1. Extract the ZIP and copy its contents to the root of the existing Git repository. Preserve the repository's .git directory, database settings and private .env. Commit and push the updated files to the branch connected to Render.
2. In the existing Render service, keep the working environment variables. Add AUTH_JWT_SECRET (a unique generated secret of at least 32 characters), AI_API_KEY, AI_API_URL, AI_MODEL and AI_AUTO_COMMENTARY=true for the evaluator’s email and AI routes. Optional AUTH_ADMIN_EMAIL and AUTH_ADMIN_PASSWORD create a dedicated local administrator or synchronize its existing password at API startup. See docs/ADMIN-SETUP.md. See docs/EVALUATION.md. For initial recovery, keep SPORTMONKS_POLL_MS at its current value (10000 in the observed deployment). Set SPORTMONKS_MAX_CALLS_PER_HOUR to your verified allocation (1800 only if your provider plan permits it). Once the feed is stable, you can test 2500ms within your plan. Deploy the latest commit. Keep Docker runtime, root Dockerfile, empty Docker Command and /api/health health check. No new service, change of URL, database reset or local Docker session is required.
3. Confirm the logs contain "Krikbuzz v0.19.4 combined startup". Open https://krikbuzz-yidd.onrender.com/api/health and verify release 0.19.4. Open https://krikbuzz-yidd.onrender.com/api/cricket-data/status and verify health=connected, a fresh lastSuccess, and liveSource=livescores or fixtures-fallback when provider credentials are configured. Without a fresh live real match, the labelled simulator should appear. A zero liveCount can be normal when no match is in progress.
4. Run `node tests/deployment-check.mjs https://krikbuzz-yidd.onrender.com` using Node 22+. The check requires no package installation. For socket and extended checks, run `npm ci --include=dev` then `node tests/site-check.mjs https://krikbuzz-yidd.onrender.com`.

An HTTP 401 indicates a token problem and 403 indicates endpoint/plan access; invalidate neither your token nor database until you have checked the diagnosis. If the fixtures fallback also reports an error, inspect the endpoint and safe diagnostic category in Render logs. Never share or commit SPORTMONKS_API_TOKEN. Google login redirect must be configured in Supabase Auth URL Configuration with Site URL https://krikbuzz-yidd.onrender.com and redirect https://krikbuzz-yidd.onrender.com/auth/callback.

The rest of this guide is for first deployment or recovery of the combined service. Existing v0.14.1 users can keep their current infrastructure.

# One Docker service for Krikbuzz Live v0.19.4

This release can serve the Next.js website, Nest API, Socket.IO and feed jobs together on the current website domain. PostgreSQL and Google login still use Supabase. A private Redis process starts inside the container by default. Use this option for one running instance. The split-service Blueprints are separate alternatives. Do not launch them alongside this option.

## Prepare before pushing to an auto-deploy branch

1. In Render open the existing KrikBuzz service at https://krikbuzz-yidd.onrender.com. Confirm that the runtime is Docker. Leave the root directory empty and use the root Dockerfile. Clear any Docker Command override such as npm start or next start. The Dockerfile must start infra/single-site.sh. A service starting @krikbuzz/web alone is still running the frontend only.
2. Back up your database. Use your existing Supabase connection and schema with compatible Prisma migrations. This runs prisma migrate deploy on startup. A database created by db push without migration history needs a reviewed baseline first. Do not reset your database. Stop the local feed before switching to the same database and provider.
3. Set these variables in the **existing service** under Environment. Use your own values and keep .env out of Git.

| Variable | Value |
|---|---|
| DATABASE_URL | Supabase transaction pooler URL on port 6543 with the same URL-encoded password and existing schema, sslmode=require, pgbouncer=true, connection_limit=3 |
| DIRECT_URL | Supabase session pooler URL on port 5432 or reachable direct PostgreSQL URL, same database and schema; connection_limit=1 |
| SUPABASE_URL | Your Supabase HTTPS project origin |
| SUPABASE_PUBLISHABLE_KEY | The project's sb_publishable_ key |
| ADMIN_EMAILS | Authorized verified Google addresses separated by commas |
| AUTH_JWT_SECRET | Preserve your existing private email-login signing secret (at least 32 characters); required for email/password sign-in |
| AUTH_ADMIN_EMAIL | Optional dedicated local administrator email, not a fan or Google-linked account |
| AUTH_ADMIN_PASSWORD | Optional private password, 12–128 characters; applied on API startup |
| SPORTMONKS_API_TOKEN | Live cricket token with permission for fixtures and livescores |
| SPORTMONKS_POLL_MS | 2500, or a higher interval if required by your provider |
| SPORTMONKS_MAX_CALLS_PER_HOUR | Your verified hourly allocation (1800 only if permitted) |
| WEB_ORIGINS | https://krikbuzz-yidd.onrender.com without a trailing slash, used if RENDER_EXTERNAL_URL is unavailable |

Do not set PUBLIC_API_URL, API_HOST, INTERNAL_API_URL or NEXT_PUBLIC_API_URL for this single-site setup. Remove any localhost or Docker-only REDIS_URL. If using an external Redis, supply that server's private URL instead. The launcher uses Render's external URL automatically. List any extra HTTPS domains in ADDITIONAL_WEB_ORIGINS. Keep just one instance and allow Render to set PORT. Do not expose Redis.

4. Copy all files inside krikbuzz-live into the repository root and deploy. Keep existing Git history. Set the health check to /api/health when the new routes are available. /health is also supported. The expected logs mention migrations, Nest application startup and API routes. In the browser, open /api/cricket-data/status and /api/matches?compact=1. An HTML 404 means the wrong image or start command is serving traffic.
5. Supabase Auth Site URL should be https://krikbuzz-yidd.onrender.com. Allow https://krikbuzz-yidd.onrender.com/auth/callback as a redirect. Keep the Google Cloud callback set to the one supplied by Supabase. If you change domains update the redirect list. Open the new deployment in a private tab and check the v0.19.4 label.

## Match local integrations

- Set AI_API_KEY, AI_MODEL, AI_API_URL and AI_MODERATION_URL to the working server-side settings. AI_AUTO_COMMENTARY=true enables automatic commentary. Without an AI key the analyst can still answer basic schedule questions and show labeled scorecard summaries.
- Preserve your VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT for browser push. Enable notifications again on the new origin. Test a future reminder on an HTTPS device.
- Copy the SPORTMONKS_* polling and schedule settings only within your provider quota. Default polling is 2.5 s. For a licensed push sender use /api/cricket-data/push and see docs/DELIVERY.md. Leave PUSH_MATCH_IDS empty until a sender is running. An active mapping disables polling for those fixtures.
- Keep CRICKET_DATA_MODE=real. Practice points are the only public reward balance. They can redeem products; old legacy balances are retained internally and excluded. The labelled canonical simulator remains active as a fallback when no fresh real match is available. Community: use existing AI configuration or optionally configure AI_MODERATION_API_KEY plus AI_MODERATION_URL for a separate OpenAI-compatible moderation service. Posts submitted during outages await private review under Admin → Community moderation.

## Verification and recovery

Run the following from the repository root with Node 24. These are read-only checks.

    npm ci --include=dev
    node tests/site-check.mjs https://krikbuzz-yidd.onrender.com

Inspect /api/health for database and Redis availability. Inspect /api/cricket-data/status separately for the last feed sync, errors, provider latency and persistence backlog. If the provider returns 401 or 403, check subscription and token. For 429 check quota. If a match is live, compare two devices, temporarily disconnect one, and confirm after reconnect that its score and commentary catch up. Sign in with an approved account to verify the control centre and test fan denial separately. Check OAuth, AI, push and product management against staging credentials before public launch.

Render can suspend idle free services. No feed job or reminder runs while the process sleeps. Expect cold starts, missed transient messages and delays on the first visit. Local Redis is volatile. PostgreSQL retains committed data. Use one active instance only. A rolling deployment can briefly overlap provider polling. Monitor memory, CPU, provider calls and subscription limits. For horizontal scaling, switch to the separate services and shared Redis in docs/RENDER.md with a capacity test. Do not treat this build as a million-user or sub-second guarantee.

The existing local docker compose setup still selects separate api and web targets. If the current service uses native Node, change the runtime in Settings → Build → Source → Edit as described above.
