# Krikbuzz v0.19.1 — Render/Supabase connection recovery

## Observed failure

The image build completed, but Prisma migrate deploy could not connect to the shared
Supabase pooler at port 5432. The error was EMAXCONNSESSION (15 session-mode clients).
This is not a build or TypeScript error. Re-uploading identical files cannot release
existing database sessions. The supplied logs identify schema public; do not switch it
to a newly created schema or database to avoid the error.

## Recover the existing service (no new Render service)

1. Back up the database. Stop the local Krikbuzz API/feed (stop-app.bat or docker compose
   down), close unused Prisma Studio/database clients, and suspend only obsolete Render
   services using the same database. Don't terminate unrelated production connections.
2. In Supabase Dashboard > Connect, select Transaction pooler and Session pooler.
   Use the exact host/project/user/password from your existing project. URL-encode the
   password if needed. Preserve the database name and existing schema.
3. In the existing Render service > Environment, set:

       DATABASE_URL=postgresql://postgres.PROJECT_REF:ENCODED_PASSWORD@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?schema=public&sslmode=require&pgbouncer=true&connection_limit=3&pool_timeout=10
       DIRECT_URL=postgresql://postgres.PROJECT_REF:ENCODED_PASSWORD@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?schema=public&sslmode=require&connection_limit=1&pool_timeout=10

   These are examples, not actual credentials. Do not literally paste PROJECT_REF or
   ENCODED_PASSWORD. If your working URL uses a different schema, preserve it on both
   URLs. Direct Supabase database access is also supported for DIRECT_URL when reachable;
   it may require IPv6 or an IPv4 add-on. Never use transaction mode for migrations.
4. Retain all existing Supabase Auth, Google OAuth, admin, Sportmonks, AI, Redis and
   notification configuration. Keep the existing Docker runtime and root Dockerfile,
   empty root-directory and Docker-command overrides, and /api/health health check.
5. Copy the complete v0.19.1 archive into the existing repository root, preserving .git
   and private .env. Push the source, never .env. Deploy the latest commit.
6. Logs should contain the v0.19.1 startup marker, migration attempt, successful or
   already-applied migrations, and Nest API startup. Verify /api/health returns
   status=ok, release=0.19.1; then check /api/cricket-data/status and /api/matches?compact=1.

If EMAXCONNSESSION is still logged after all four attempts, the active migration pool
is still exhausted. Review the pooler/database connection metrics in Supabase and close
unused clients or use a reachable direct migration endpoint. Contact Supabase support
if the pool stays full despite stopping old clients. Do not reset production data,
run db push, disable migration locks, or skip migrations. Increasing a pool-size setting
has database resource implications and is not a substitute for identifying excess clients.

## Changes in this release

- Prisma's Db singleton uses a transaction-mode runtime URL for recognized Supabase
  shared poolers on 5432 or 6543. It caps the Prisma runtime pool at three connections
  per Db instance (preserving lower limits). Other Postgres hosts keep their explicit
  connection limits and use three by default when not specified.
- Migration runner uses DIRECT_URL if set. For a recognized Supabase shared pooler, it
  derives the corresponding session-mode 5432 URL if DIRECT_URL is absent. For ordinary
  PostgreSQL it uses the original URL. It caps migration connections at one and checks
  that the database name and schema agree. The same Supabase project must be selected.
- Explicit transaction-mode DIRECT_URL is rejected. Runtime prepared statements are
  disabled with pgbouncer=true for shared Supabase transaction pooling. Existing
  transaction-scoped row locks and advisory transaction locks are unchanged.
- The runner retries EMAXCONNSESSION only, after 5, 10 and 20 seconds, and stops on
  real migration failures. It never marks migrations complete, changes migration SQL,
  disables advisory locking, or starts an API against an unverified schema.
- Both Docker modes and alternative API deployment Blueprints use the migration runner.
  Standalone migrations can be run with npm run db:deploy after npm ci, using configured
  environment variables. The project schema itself does not require DIRECT_URL, so
  Prisma generation and existing migration history remain unchanged.
- No provider polling change or guaranteed end-to-end latency improvement is claimed.

## Verification

From the repository root, with Node 22 or later:

    node --test tests/database-startup.test.cjs tests/deployment-check.test.mjs
    node tests/source-consistency.cjs
    npm ci
    npm run build

The first two commands require no external dependencies. The unit tests simulate the
reported session exhaustion and migration success; no real Supabase database or Render
service was contacted. After deployment, run node tests/deployment-check.mjs with the
actual Render URL to verify the public endpoint contract.

The database connection cap is per process, not a guarantee of global session capacity.
One million concurrent users still requires paid infrastructure and real load testing.
