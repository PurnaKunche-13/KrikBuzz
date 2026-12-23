# v0.7 Google sign-in responsiveness
The supplied screen recording shows another local application entering its authenticated meeting dashboard shortly after Google sign-in and then returning to the login screen. It does not show cricket feed timing or an instrumented OAuth benchmark.

Changes:
- Supabase's INITIAL_SESSION subscription replaces competing getSession initialization.
- OAuth callback prefetches its allowlisted destination while exchanging the PKCE code. Next.js client routing replaces the callback route without a forced full-page reload.
- The fan profile renders as soon as /auth/me completes; prediction history loads afterward. Duplicate refresh requests are coalesced per access token. Periodic profile refresh is limited to visible tabs, every 30 seconds, and real ball updates do not repeatedly authenticate the user.
- Returning accounts with unchanged roles require one database read after Supabase user verification, instead of a read plus unconditional upsert.
- Admin overview includes the verified viewer and mode, removing two extra frontend requests. Server RBAC remains mandatory.
- Immediate login/sign-out progress states, account verification and retry states. Sign-out still uses global scope and waits for Supabase confirmation. It is not simulated.
- The fan profile displays elapsed wall time from the Google button click to verified application profile, plus time from successful token exchange to profile. Includes network/Google interaction; not an HTTP-only timing metric. Browser session stores timing values, not additional tokens.
- Preconnect hints to the configured API and Supabase origins.

Security: Supabase user verification still occurs for each protected API call; no unverified JWT parsing, role-cache shortcuts or bypasses. The admin allowlist and database suspension checks remain. Google/Supabase network time, user interaction, regional latency, database pool warmup and device load are external dependencies. No fixed login latency can be guaranteed. Supabase's global logout revokes refresh sessions; already issued access JWTs may remain valid until expiry. No password flow has been introduced.

For an upgrade: stop the old stack, extract into a new folder, copy .env privately, run run-app.bat. No database migration is added. Try Google sign-in with the same browser/account, then open Profile to read the timing. Test first-time and returning sign-in separately (and sign-out). Use browser DevTools Network to distinguish Google, Supabase, callback and /auth/me delays. Do not share tokens or secrets. Compare across at least several runs with the same network and account state.

The live-score feed and its provider polling interval are unchanged in this release.
