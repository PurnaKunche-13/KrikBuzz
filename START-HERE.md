# Recover the existing Render website

The active site at https://krikbuzz-yidd.onrender.com was still serving v0.13.1 with an empty API origin. Its /api/health and /api/cricket-data/status routes returned HTTP 404. The previous https://krikbuzz-1n1v.onrender.com address also returned HTTP 404.

Keep the active service and its URL. In Render, open its Settings → Build → Source → Edit, select the same repository and branch, and change Runtime to Docker. Set the Dockerfile path to ./Dockerfile, leave Root Directory empty, and clear any Docker Command override. Use the free instance if that is your existing plan. Render builds the container remotely. You do not need Docker Desktop running on your computer.

Before switching runtime, push the updated source to the connected branch, set the environment variables below and back up the existing database. Changing the runtime may start a deploy immediately. Set the health check to /api/health. Do not create an additional paid service. If starting a new service instead, the default render.yaml and render-single.yaml are equivalent single-service Blueprints; render-split.yaml is a separate paid alternative. Review any Blueprint changes before syncing an existing Blueprint.

After deployment, the logs should include "Krikbuzz v0.14.1 combined startup". Run `node tests/deployment-check.mjs https://krikbuzz-yidd.onrender.com` from the repository root (Node 22+; no npm install required). Only a passing remote test confirms recovery.

# One Docker service for Krikbuzz Live v0.14.1

This release can serve the Next.js website, Nest API, Socket.IO and feed jobs together on the current website domain. PostgreSQL and Google login still use Supabase. A private Redis process starts inside the container by default. Use this option for one running instance. The split-service Blueprints are separate alternatives. Do not launch them alongside this option.

## Prepare before pushing to an auto-deploy branch

1. In Render open the existing KrikBuzz service at https://krikbuzz-yidd.onrender.com. Confirm that the runtime is Docker. Leave the root directory empty and use the root Dockerfile. Clear any Docker Command override such as npm start or next start. The Dockerfile must start infra/single-site.sh. A service starting @krikbuzz/web alone is still running the frontend only.
2. Back up your database. Use your existing Supabase connection and schema with compatible Prisma migrations. This runs prisma migrate deploy on startup. A database created by db push without migration history needs a reviewed baseline first. Do not reset your database. Stop the local feed before switching to the same database and provider.
3. Set these variables in the **existing service** under Environment. Use your own values and keep .env out of Git.

| Variable | Value |
|---|---|
| DATABASE_URL | The working Supabase session pooler URL on port 5432 with a URL-encoded password, the same schema, sslmode=require and a small connection_limit such as 5 |
| SUPABASE_URL | Your Supabase HTTPS project origin |
| SUPABASE_PUBLISHABLE_KEY | The project's sb_publishable_ key |
| ADMIN_EMAILS | Authorized verified Google addresses separated by commas |
| SPORTMONKS_API_TOKEN | Live cricket token with permission for fixtures and livescores |
| WEB_ORIGINS | https://krikbuzz-yidd.onrender.com without a trailing slash, used if RENDER_EXTERNAL_URL is unavailable |

Do not set PUBLIC_API_URL, API_HOST, INTERNAL_API_URL or NEXT_PUBLIC_API_URL for this single-site setup. Remove any localhost or Docker-only REDIS_URL. If using an external Redis, supply that server's private URL instead. The launcher uses Render's external URL automatically. List any extra HTTPS domains in ADDITIONAL_WEB_ORIGINS. Keep just one instance and allow Render to set PORT. Do not expose Redis.

4. Copy all files inside krikbuzz-live into the repository root and deploy. Keep existing Git history. Set the health check to /api/health when the new routes are available. /health is also supported. The expected logs mention migrations, Nest application startup and API routes. In the browser, open /api/cricket-data/status and /api/matches?compact=1. An HTML 404 means the wrong image or start command is serving traffic.
5. Supabase Auth Site URL should be https://krikbuzz-yidd.onrender.com. Allow https://krikbuzz-yidd.onrender.com/auth/callback as a redirect. Keep the Google Cloud callback set to the one supplied by Supabase. If you change domains update the redirect list. Open the new deployment in a private tab and check the v0.14.1 label.

## Match local integrations

- Set AI_API_KEY, AI_MODEL, AI_API_URL and AI_MODERATION_URL to the working server-side settings. AI_AUTO_COMMENTARY=true enables automatic commentary. Without an AI key the analyst can still answer basic schedule questions and show labeled scorecard summaries.
- Preserve your VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT for browser push. Enable notifications again on the new origin. Test a future reminder on an HTTPS device.
- Copy the SPORTMONKS_* polling and schedule settings only within your provider quota. Default polling is 2.5 s. For a licensed push sender use /api/cricket-data/push and see docs/DELIVERY.md. Leave PUSH_MATCH_IDS empty until a sender is running. An active mapping disables polling for those fixtures.
- Keep the old demo simulator disabled for hosted real data. Reward-bearing predictions for real games still require a verified pre-delivery cutoff. The retired Google score route stays disabled.

## Verification and recovery

Run the following from the repository root with Node 24. These are read-only checks.

    npm ci --include=dev
    node tests/site-check.mjs https://krikbuzz-yidd.onrender.com

Inspect /api/health for database and Redis availability. Inspect /api/cricket-data/status separately for the last feed sync, errors, provider latency and persistence backlog. If the provider returns 401 or 403, check subscription and token. For 429 check quota. If a match is live, compare two devices, temporarily disconnect one, and confirm after reconnect that its score and commentary catch up. Sign in with an approved account to verify the control centre and test fan denial separately. Check OAuth, AI, push and product management against staging credentials before public launch.

Render can suspend idle free services. No feed job or reminder runs while the process sleeps. Expect cold starts, missed transient messages and delays on the first visit. Local Redis is volatile. PostgreSQL retains committed data. Use one active instance only. A rolling deployment can briefly overlap provider polling. Monitor memory, CPU, provider calls and subscription limits. For horizontal scaling, switch to the separate services and shared Redis in docs/RENDER.md with a capacity test. Do not treat this build as a million-user or sub-second guarantee.

The existing local docker compose setup still selects separate api and web targets. If the current service uses native Node, change the runtime in Settings → Build → Source → Edit as described above.
