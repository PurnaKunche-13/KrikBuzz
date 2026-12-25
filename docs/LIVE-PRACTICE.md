> **v0.16.2 update:** The practice-point balance is now used for product redemption. Public real cricket has no simulator or legacy points display. These historical notes describe earlier releases; the feed still lacks verifiable pre-delivery timing. The current practice game is free, not a verified timed contest or cash wager.

# Live match practice predictions — v0.15.5

In the real match centre and Predictions page, Google-authenticated fans can choose one of nine outcomes and confirm once for the third recorded delivery after the latest coherent provider snapshot. Wides and no-balls count as deliveries; the target is not three legal balls ahead. The current score display still uses legal overs.

The server validates the match's active status, score and fresh delivery cursor, and stores the locked selection using an atomic transaction and a unique user/match/innings/anchor constraint. If the feed advances during confirmation, the client must pick again. If the delivery feed is incomplete, stale, or play is interrupted, confirmation is unavailable until a valid snapshot arrives. A new innings creates a new scope. Pending predictions are voided on innings change or completion. As of v0.15.7, correct outcomes earn the shown practice points; incorrect predictions deduct up to 3 available practice points, with a zero floor. Previously settled wrong outcomes with zero penalty are preserved. Repeated confirmations and provider replays do not duplicate points. Same-innings outcome corrections can revise practice results; the provider's ordered delivery history must remain reliable.

**Important:** The existing real-match provider integration has no trustworthy pre-delivery cutoff signals. A third-delivery buffer does not prove a target has not happened in the stadium. This is therefore a recreational, non-redeemable practice mode, not a fair timed contest. It does not credit the wallet, leaderboard, streak rewards or merchandise redemption. Existing reward-bearing real-match markets remain closed. Do not enable the simulator against your production wallet database. A trusted pre-delivery event source and separately verified settlement integration is required before offering points redeemable for merchandise on real matches.

Practice picks and results use authenticated HTTP, with a refresh after observed delivery sequence changes, a background refresh roughly every 6–7 seconds on the visible card and manual refresh. My Prediction History and My Points refresh automatically as well. Live score WebSocket behavior is unchanged. Provider ingestion delays and missing ball histories can delay or prevent matching; sub-second practice settlement is not claimed.

## Upgrade existing Render service

1. Back up Supabase. Keep the existing environment variables and credentials.
2. Replace the repository source files with this release (do not commit your private .env).
3. Push changes to the configured GitHub branch and deploy the existing service. Keep its existing deployment configuration.
4. The single-service entrypoint runs Prisma migrate deploy. The additive migration creates two practice tables and indexes without deleting existing tables. RLS prevents direct anonymous/authenticated client access; the server Prisma connection must use a privileged database role or the table owner.
5. Sign in with Google, open a real match in active play, select an outcome and confirm when a coherent delivery feed is available. Confirmed predictions are immutable.

No new environment variable, paid worker, or cricket provider is required for practice mode. The mode remains subject to the existing API plan's ball-by-ball coverage.

## Verification

See the focused practice rules and controller/service integration tests under apps/api/src. They include transaction doubles rather than a live Supabase instance. Production credentials and a verified live provider test were not available in the build environment.

See [Practice points and prediction history](PRACTICE-POINTS.md) for the v0.15.7 balance and correction rules.
