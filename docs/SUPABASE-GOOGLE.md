# Supabase PostgreSQL and Google OAuth setup

This release uses hosted Supabase PostgreSQL as the application database and Supabase Auth as the identity provider. Redis remains the WebSocket/event distribution infrastructure. No hosted account or API key is included. Do not send passwords or secret keys in chat or commit them to source control.

## 1. Create a Supabase project
1. Create a project in https://supabase.com/dashboard.
2. In SQL Editor, create a non-exposed schema:
   ```sql
   CREATE SCHEMA IF NOT EXISTS krikbuzz;
   REVOKE ALL ON SCHEMA krikbuzz FROM anon, authenticated;
   ```
   Do not add krikbuzz to the Data API exposed schemas. The NestJS server uses Prisma; clients never directly query application tables.
3. From Connect, copy the **Transaction pooler** (port 6543) for DATABASE_URL and **Session pooler** (port 5432) for DIRECT_URL. Use the same URL-encoded password and existing database/schema. For a new project created above, set schema=krikbuzz on both; for an existing project preserve its existing schema instead. Use sslmode=require, pgbouncer=true and connection_limit=3 on DATABASE_URL; use sslmode=require and connection_limit=1 on DIRECT_URL. Docker startup runs migrations through DIRECT_URL. See [database-pool recovery](DATABASE-POOL-RECOVERY.md).
4. From the project settings copy the project URL and publishable key (or legacy anon key). Never use a service-role/secret key in frontend public variables.

## 2. Google OAuth
1. In Google Cloud Console create or select a project, configure Google Auth Platform consent/branding, audience, and test users if using testing mode.
2. Create an OAuth client of type Web application. In Supabase Authentication > Providers > Google, copy the displayed callback URL (typically https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback). Add that exact URL to Google's authorized redirect URIs. Add the relevant application origin under authorized JavaScript origins if required.
3. Copy Google client ID and secret into Supabase's Google provider configuration and enable it. The Google client secret stays in Supabase, not .env or the browser.
4. In Supabase Authentication > URL Configuration set Site URL to http://localhost:3000 and add http://localhost:3000/auth/callback to allowed redirect URLs. Add exact HTTPS production site origin and callback when deploying. Disable other login providers/password signups for a Google-only project. The app uses PKCE and exchanges the one-time code via the callback route.
5. Set ADMIN_EMAILS to your verified Google account email (comma-separated for several admins), or run configure-admin.bat. See ADMIN-SETUP.md for diagnostics and the optional explicitly configured Supabase Auth UUID allowlist. The NestJS backend derives role from this server-side allowlist, not Google display name or editable metadata. Rebuild/restart after changing it.

Official guidance:
- https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- https://supabase.com/docs/guides/database/prisma
- https://supabase.com/docs/guides/auth/sessions/pkce-flow

## 3. Configure and run on Windows
Run setup.bat to generate/open .env. Example (replace all placeholders):
```dotenv
DATABASE_URL=postgresql://postgres.PROJECT_REF:PASSWORD@POOLER_HOST:6543/postgres?schema=krikbuzz&sslmode=require&pgbouncer=true&connection_limit=3
DIRECT_URL=postgresql://postgres.PROJECT_REF:PASSWORD@POOLER_HOST:5432/postgres?schema=krikbuzz&sslmode=require&connection_limit=1
SUPABASE_URL=https://PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
ADMIN_EMAILS=your-google-email@example.com
SPORTMONKS_API_TOKEN=YOUR_CRICKET_API_TOKEN
CRICKET_DATA_MODE=real
SPORTMONKS_PAST_DAYS=30
SPORTMONKS_FUTURE_DAYS=30
```
Save .env, run configure-cricket.bat if you prefer its token prompt, then run run-app.bat. Use http://localhost:3000 and http://localhost:3000/admin. Both routes use Google login; admin APIs reject non-admin accounts. Docker builds public Supabase settings into the web app; rebuild after editing them. No local PostgreSQL container is started. Docker down does not delete your Supabase database.

## Existing releases
Back up the original database before migration. A new Supabase project starts empty; it does not automatically migrate previous local database data. Old password-authenticated rows are not automatically linked to Google identities: a matching email collision requires a reviewed migration/identity binding by the database administrator. Preserve points, ledger, and order history during migration. Do not simply delete existing users or set authSubject based on an unverified address. Admins are configured through ADMIN_EMAILS and the optional ADMIN_USER_IDS server allowlist; legacy ADMIN_PASSWORD and JWT_SECRET are not used.

## Mobile
The optional Expo WebView wrapper is not a verified native Google sign-in flow. Google OAuth may reject embedded WebViews; use the system browser/PWA for now. Native deep-link OAuth and device distribution require further implementation and validation.

## Production
The auth endpoint is called from the backend for validation. Scale and availability of this integration have not been measured; production needs validated JWT caching/verification, load tests, database pooling, monitoring and recovery. Configure HTTPS, exact allowed origins, backups and account recovery. Never expose database credentials.
