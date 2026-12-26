# Runtime corrective update

Baseline: local submission-update source, not independently matched to deployed Git commit. Inventory before edits: email auth/admin, demo scoreboard, batting/bowling, wicket details, commentary, next-over predictions/history, leaderboard, chat/moderation, Ask/voice, summaries, push, PWA, native replay and Redis gateway code present. Legacy optional modules exist but were already excluded from active controllers/UI. No restoration from unverified commits attempted. No feature removed in this patch.

## Changed files
- ai-commentary.ts: two concurrent jobs, 15-second bounded historical backfill, retry jitter and sanitized error categories. No jobs deleted. Current-first scheduling and durable terminal failure states still pending.
- contract-ai.ts: HTTP status and response/transport diagnostics without logging credentials.
- live.ts: smaller settlement batches, slower polling, single atomic update for non-over deliveries. Existing scoring and completed-over transaction retained.
- engine.ts: maps legacy generic batter/bowler names on future demo events, preserving stats; historical JSON and commentary unchanged.
- demo-centre.tsx/globals.css: independent scorecard/commentary and prediction/leaderboard stacks, compact outcome labels. Mobile ordering changes (leaderboard follows predictions); browser verification pending.

## Before/after regression matrix
All listed baseline features are source-present, not independently runtime-verified. Auth, admin, chat, moderation, Ask, summaries, push, PWA, voice, Redis, native replay: unchanged, NOT TESTED. Scoreboard, simulator, player names, scorecard, commentary, prediction history, settlement, leaderboard, responsive layout: modified or affected, NOT TESTED. Optional legacy features remain in baseline inactive state; restoration requires actual Git comparison.

## Evidence and blockers
Five changed TS/TSX files parse without syntax diagnostics; not a typecheck. Production build FAIL (Prisma executable missing). No deployed modifications, real AI responses, database metrics, Docker, browser, endurance or 50-client test verified. No claim of resolved contention. Connection budget and measured transaction tuning remain pending. No database migrations or credentials changed. Roll back by restoring previous source release if needed; do not deploy until CI and staging pass. See evidence/runtime logs. Prior release benchmarks are not evidence for this update.
