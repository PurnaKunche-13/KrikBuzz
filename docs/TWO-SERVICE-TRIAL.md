# Connect your existing website to a trial API

Keep https://krikbuzz-1n1v.onrender.com as the website. The earlier krikbuzz-q0wr address returned 404. The web service logs should show @krikbuzz/web. The new API service should run NestJS.

1. Copy the extracted krikbuzz-live contents into the existing GitHub repository. Keep render-trial.yaml at the root next to package.json. Do not upload .env. The current website can remain on v0.13.1 while you add the backend.
2. In Render, select New → Blueprint, connect that repository and enter **render-trial.yaml** under Blueprint Path. Leave the root directory empty. Verify that the preview lists only krikbuzz-api and krikbuzz-cache, both free. Stop if Render shows charges or an existing resource conflict. Do not apply the other YAML files for this trial.
3. Use the following five values from your working local .env in the Blueprint prompts. Keep secrets in Render.

| Variable | Source |
|---|---|
| DATABASE_URL | Supabase transaction pooler on port 6543 with same schema as local, URL-encoded password, sslmode=require, pgbouncer=true and connection_limit=3; configure DIRECT_URL for session port 5432 or direct access |
| SUPABASE_URL | Supabase project HTTPS URL |
| SUPABASE_PUBLISHABLE_KEY | Public sb_publishable_ key |
| ADMIN_EMAILS | Your authorized Google account email |
| SPORTMONKS_API_TOKEN | Licensed provider token used on your computer |

4. Back up the database before applying. The API runs prisma migrate deploy on startup. Use a database with compatible migration history. If you used db push without migrations see docs/SUPABASE-GOOGLE.md and reconcile history on a copy first. Stop the local API before using the same database and feed credentials remotely.
5. Apply the trial Blueprint. It sets WEB_ORIGINS to https://krikbuzz-1n1v.onrender.com and connects Redis. If your website address changes, edit this value in render-trial.yaml and update Supabase redirects. Never put the website address in PUBLIC_API_URL.
6. Open the new krikbuzz-api service and copy its actual public HTTPS address. Open that address followed by /health and confirm {"status":"ok"}. Check /cricket-data/status and /matches?compact=1 on that same API. An HTTP 404 HTML page usually means you opened the website. Provider 401 or 403 means check the token or subscription, and 429 means check quotas.
7. Open the original KrikBuzz website service → Environment. Set PUBLIC_API_URL to the API address from step 6, with no path. Preserve SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Remove any stale INTERNAL_API_URL pointing to a local Docker service. Save and deploy. No database or cricket token is needed in the website service.
8. In Supabase Auth set Site URL to https://krikbuzz-1n1v.onrender.com and add https://krikbuzz-1n1v.onrender.com/auth/callback to allowed redirects. Confirm login, schedule and live scores in a private browser window.

The API runs the cricket feed in the same process in combined mode. Keep this service at one instance. Free Render services sleep after inactivity, can take time to wake, and share the workspace hours. Free Key Value may lose its contents on restart. The provider plan and Supabase limits still apply. This configuration is for testing only. For always-on split services see RENDER-FIX.md. Do not run both setups against the same feed.

Render references: https://render.com/docs/free and https://render.com/docs/infrastructure-as-code
