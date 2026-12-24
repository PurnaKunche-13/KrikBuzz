# Paid alternative — Keep your current Krikbuzz website on Render

Your existing https://krikbuzz-yidd.onrender.com service serves Next.js. The public v0.13 JavaScript pointed to localhost:4000 and had no Supabase client configured. The website cannot start the cricket feed on its own.

## 1. Update the repository

Back up your database. Replace the GitHub project source with the contents of this folder. Keep render-backend.yaml, apps, packages and package-lock.json at the repository root. Never upload your .env. Leave the existing krikbuzz web service in place. An automatic web deploy may show a configuration warning until step 3.

## 2. Add the missing backend once

In Render choose New → Blueprint, connect the same repository and set **Blueprint Path** to **render-backend.yaml**. Leave the root directory empty. Review the price before applying. This creates three paid services in Singapore and no extra frontend.

| Service | Purpose |
|---|---|
| krikbuzz-api | REST, admin, WebSockets and database migrations |
| krikbuzz-feed | One active worker polls the cricket feed and imports fixtures |
| krikbuzz-cache | Private Redis-compatible Key Value for scores and worker status |

Enter these five values in the Blueprint prompts using your existing local configuration.

- DATABASE_URL — Supabase session pooler, port 5432. Use the same private schema and migration history. Example query parameters are ?schema=krikbuzz&sslmode=require&connection_limit=5&pool_timeout=10. Check docs/SUPABASE-GOOGLE.md before migrating an existing database.
- SUPABASE_URL — your project HTTPS URL.
- SUPABASE_PUBLISHABLE_KEY — public sb_publishable_ key.
- ADMIN_EMAILS — verified admin Google email.
- SPORTMONKS_API_TOKEN — cricket provider token with livescore and fixtures access.

WEB_ORIGINS is already set to https://krikbuzz-yidd.onrender.com on the API in this file. Change it before applying if you change website addresses. REDIS_URL and the worker database reference are wired automatically. Do not also apply render-split.yaml or render.yaml. They provision separate full-stack alternatives.

Wait for migrations and the worker to start. Copy the actual public HTTPS address from krikbuzz-api. The API's root can return 404. Check /health for ok and /cricket-data/status for connected and a recent lastSuccess.

## 3. Link the existing website

In Render → krikbuzz → Environment, set these three variables. Replace the example values.

    PUBLIC_API_URL=https://YOUR-ACTUAL-API-HOST.onrender.com
    SUPABASE_URL=https://YOUR-PROJECT.supabase.co
    SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR-PUBLIC-KEY

Use the API origin without /health, /api or a trailing path. Do not use localhost or the website address. Remove any stale INTERNAL_API_URL pointing to a local Docker service. Keep database passwords, sports tokens, AI keys and Supabase secret keys off this web service. Save and deploy the v0.13.2 code. The existing Dockerfile web target works. For native Node with the repository root, use these commands.

    npm ci --include=dev && npm run build -w @krikbuzz/web
    cd apps/web && ../../node_modules/.bin/next start -H 0.0.0.0 -p $PORT

In Supabase Auth set the website URL to https://krikbuzz-yidd.onrender.com and allow https://krikbuzz-yidd.onrender.com/auth/callback. Leave your local callback allowed if still developing locally. Sign in with your authorized account.

## 4. Verify

Stop local Docker after the hosted services are ready so two workers do not poll the same provider or write to the same database. Open the website in a private window and confirm v0.13.2. From the repository root with Node 24 installed run the following, replacing the API address.

    npm ci --include=dev
    node tests/render-check.mjs https://krikbuzz-yidd.onrender.com https://YOUR-ACTUAL-API-HOST.onrender.com

If the feed status reports a missing heartbeat, inspect the worker logs and shared Redis reference. For provider 401 or 403 check the worker token and subscription. For 429 check the quota. Check /matches?compact=1 on the API for imported fixtures. An empty live tab is normal between matches. Check All for the full schedule. A website API error with working API URLs often means WEB_ORIGINS does not match the browser origin. The API's /health alone does not test the worker.
