# Deploy Krikbuzz Live v0.20.0 to your existing Render service

1. Back up Supabase. Keep your existing git history and production secrets. Extract the **entire** source archive; do not copy only community-games.ts, Prisma schema, or individual files across releases. The Prisma model mismatch that caused TS2344 is prevented by source consistency verification and Prisma generation.
2. Commit the updated source to the existing GitHub repository after reviewing changes. Do not commit .env, node_modules, credentials, .next or dist.
   ```sh
   git add -A
   git commit -m "Upgrade Krikbuzz to evaluator-focused v0.20.0"
   git push origin HEAD
   ```
3. In Render use the existing Docker web service, Dockerfile at repository root, health path /api/health. No local Docker installation is necessary for Render's build. Retain DATABASE_URL for existing Supabase records and existing AUTH_JWT_SECRET if already set. Set CRICKET_DATA_MODE=demo (or real with optional licensed Sportmonks token); both include demo. Set AUTH_JWT_SECRET to a strong random 32+ character secret if missing, AUTH_ADMIN_EMAIL/AUTH_ADMIN_PASSWORD for email admin provisioning (do not reuse an existing fan or Google account), AI_API_KEY, AI_API_URL, AI_MODEL. VAPID credentials required for real browser push. Keep Supabase URL/public key and Google redirect configuration for optional OAuth. Do not share secrets in logs.
4. Deploy the latest commit. The single launcher runs prisma migrate deploy before Nest startup. Do not use database reset. Confirm health status ok and release 0.20.0, then GET /api/matches includes demo and /api/matches/demo/balls?since=0 returns stored sequence.
5. Run the test from a machine with network access:
   ```sh
   npm ci
   npm run test:live -- https://YOUR-RENDER-URL.onrender.com
   ```
   Sign up through the profile page, open demo, submit an over prediction, observe automatic settlement; verify chat with configured AI, Ask the Match, voice (supported browser), wicket push preferences, disconnect/reconnect and offline cache. Test on staging first.
6. Free Render may spin down and cold-start. A single free instance is **not an always-on or scalable production guarantee**. Use shared Redis + multiple gateway replicas + private worker and PostgreSQL pooling for serious traffic. Run the real multi-instance and production tests before claiming sub-second delivery.

See README and docs/COMPLIANCE.md.
