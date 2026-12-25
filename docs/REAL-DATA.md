# Real cricket data — Sportmonks
Krikbuzz Live defaults to real mode. No dummy fixtures, fictional players or synthetic balls are seeded in this mode. Old demo matches remain stored on upgrades but public endpoints exclude them. Demo reward inventory is hidden. The server never switches automatically to demo when the provider fails.

## Obtain and configure a token
1. Visit https://www.sportmonks.com/cricket-api/ and choose a trial or plan that covers the competitions you need. Confirm permission to redistribute the feed for your intended app, including public display and commercial traffic. The cited plans and API limits can change.
2. Generate your API token in your Sportmonks account.
3. Run setup.bat to create .env. Run configure-cricket.bat and enter the token in the hidden prompt. Alternatively edit root .env privately:
   ```
   CRICKET_DATA_MODE=real
   SPORTMONKS_API_TOKEN=YOUR_OWN_TOKEN
   SPORTMONKS_POLL_MS=2500
   SPORTMONKS_MAX_CALLS_PER_HOUR=1800
   SPORTMONKS_SCHEDULE_MS=300000
   ```
4. Run run-app.bat. For an already running stack, `docker compose up -d --build api web` recreates the services when configuration changes. Keep the database volume.
5. Open http://localhost:3000. The source label, provider status, last sync time and provider match status appear in the UI. Check http://localhost:4000/cricket-data/status for connection information. This endpoint never returns the token. The API health endpoint only checks PostgreSQL and Redis, not provider reachability.

## Data flow and scope
The backend polls Sportmonks cricket REST API v2.0, using fixtures with starts_between (previous 30 days through next 30 days, configurable) and livescores with teams, innings totals, batting, bowling, scoreboards, lineup, venue, league and balls.score includes. The schedule refreshes every 5 minutes by default; live data is requested every 2.5 seconds, when the preceding request has finished and the configured request budget permits. Detailed requests for selected non-live fixtures are queued centrally and rate limited. Pagination is capped at 10 schedule pages per refresh, and the detail queue processes up to three extra fixtures per background cycle. Coverage depends on the subscribed leagues, events actually provided, data availability and provider limits. These are default engineering choices, not provider latency guarantees.

Postgres stores snapshots and stable provider ball IDs. New provider deliveries receive local per-match sequence numbers and a durable outbox event. Repeated provider snapshots do not create duplicate deliveries. Changed known delivery records append labeled correction events. Initial historical imports are labeled backfill, not new live notifications. Missing/deleted provider balls are not reconciled automatically in this version. Historical delivery totals are not fabricated; the innings snapshot is separately authoritative. Redis/WebSocket distributes the lightweight headline as soon as the provider response is read, independent of database persistence. Durable delivery events and full details are reconciled separately; the web app recovers missed durable events. See LIVE-LATENCY.md. A successful sync may legitimately return zero matches. Provider downtime shows last known real data with an unavailable status; no simulator fallback.

Next-ball and next-over points predictions for real matches are closed in both API and UI. A polling feed has no guaranteed advance signal that a ball has not yet occurred. Opening a reward-bearing prediction window against potentially delayed data would be unreliable and unfair. This release preserves prediction records, points, admin void controls and the simulator-only prediction implementation. A production provider contract with trusted pre-delivery lock and official event time/correction semantics is required before enabling real prediction settlement. Existing demo-points balances may still exist in upgraded databases; use a fresh database for production reward issuance.

AI, browser voice and notifications retain independent requirements. AI responses and optional commentary are derived from available provider fields, not a separate official commentary feed. Player comparison is limited to supplied innings stats; missing lineup/stats are displayed as unavailable. Short videos and fan content remain community-submitted, rewards administrator configured. Native push, full-scale testing and commercial data licensing remain outstanding.

## Provider resilience in v0.14.2

The live route first tries the standard relationships and then the documented core team and runs relationships when the provider rejects parameters. If both return HTTP 400/422 (or the dedicated route is unavailable with 404), the worker queries the authenticated fixture-list endpoint across a bounded recent date window, uses official innings totals and status, and probes livescores again after five minutes. Fixture fallback polls at least 15 seconds apart, limits pagination to four pages, and charges every request against the configured hourly budget. A partial or failed scan cannot report a healthy live sync.

When live details are rejected, the worker retries the smaller scorecard request, then fetches one active fixture per refresh from the fixture detail endpoint when necessary. It never applies a mismatched detailed score to a newer headline. Missing relationships stay unavailable. In-progress fixtures remain real provider data; there is no synthetic fallback.

Status exposes liveSource, liveFallbackReason, liveCount, lastScheduleSuccess and liveRetryAt. A fresh fallback is a real Sportmonks sync; it can have zero live matches. Explicit provider states such as NS, Postp. and Finished override the coverage flag. An old LIVE / NS row is corrected in API reads until the next schedule sync saves the correct status. Persistent request failures back off rather than consuming the quota; authentication and rate limits are handled separately. Provider messages show only a safe error category, HTTP status and endpoint, never the token or raw response.

The Sportmonks token is server-only. Never put it in NEXT_PUBLIC_* variables, mobile source, screenshots or Git commits.

## Documentation
- https://www.sportmonks.com/cricket-api/
- https://docs.sportmonks.com/v2/cricket-api/our-api/fixtures/get-all-fixtures
- https://docs.sportmonks.com/v2/cricket-api/our-api/fixtures/get-fixture-by-id
- https://docs.sportmonks.com/v2/cricket-api/relationships/scoreboards
- No claim of provider response compatibility or actual live data access until a valid cricket token is configured and exercised.

Since v0.16.0 the labelled evaluator match demo always runs alongside real matches. CRICKET_DATA_MODE=demo enables demo-only development and the older simulator features. See EVALUATION.md.
