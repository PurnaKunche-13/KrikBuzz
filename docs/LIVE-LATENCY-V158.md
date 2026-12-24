# Live score responsiveness — v0.15.8

The reported timing showed a 10,000 ms scheduled provider poll, 129 ms for the latest API request and a 307 ms estimated server-to-browser delay. These are different measurements. Neither request duration nor delivery duration reveals the delay between a real delivery and its publication by the cricket provider.

## Existing Render service

1. Back up the existing database and retain all existing environment settings and OAuth configuration.
2. Push this release to the Git branch currently connected to the existing service. No new service or database reset is needed.
3. Open Render > your current Krikbuzz service > Environment. Change `SPORTMONKS_POLL_MS` from `10000` to `2500`. An existing environment value overrides the packaged defaults.
4. Set `SPORTMONKS_MAX_CALLS_PER_HOUR` to the hourly request allowance available exclusively to this ingestion process. Use `1800` only if your plan and other limits permit it. Do not run a local ingester against the same allocation simultaneously.
5. Save and deploy. Check `/api/health` for release 0.15.8, and `/api/cricket-data/status` for `health`, `lastSuccess`, `pollMs`, `perFixturePollMs`, `liveSource`, `fallbackLane`, `callsLastHour` and `hourlyBudget`. Between matches the interval is intentionally slower.

## What changed

- With an allocation of 1,800 requests/hour, a 2,500 ms active target uses up to 1,440 scheduled live requests/hour on the dedicated livescores endpoint. The implementation reserves capacity for other requests and rate-limit recovery. The quota and minimum interval are enforced on the server.
- When livescores is unavailable for supported recoverable errors, the fallback fetches each known live fixture directly, alternating between active fixtures, and periodically discovers new matches through a bounded fixture-list scan. Under the example allocation, an individual known fixture is refreshed about every 2.85 seconds for a single live match, excluding discovery, retries, request delays and backoff. Multiple live matches share the polling budget; approximate per-fixture interval is reported separately. Discovery normally occurs every 60 seconds while known matches are live (longer for smaller quotas).
- Without active fixtures the interval is at least 10 seconds. Errors and HTTP 429 reduce polling frequency. Provider daily limits, burst limits and cached responses may require slower settings.
- The latest headline is published via the existing Redis and Socket.IO path. A public match-specific cached headline REST endpoint lets reconnecting clients fetch the latest snapshot without initiating another provider request. Full statistics and event replay continue to use the existing durable path. Older detailed data must not overwrite the current innings headline.
- Live two-team score cards display Batting and Bowling when provider data establishes the roles. A team that has not batted does not receive an invented score. Unknown roles or breaks show neutral status text.

## What this does not establish

A 2.5-second poll is a 75% reduction from a 10-second interval, not an end-to-end speed guarantee. Polling once each second requires at least 3,600 requests/hour before scorecard and other calls. Genuine sub-second physical-ball updates generally require a suitably licensed low-latency push provider. The existing trusted push ingestion endpoint is documented in DELIVERY.md; no new provider contract, upstream stream or live deployment was tested for this release. Leave push mappings disabled unless a verified sender is active.

Free-tier cold starts, provider publication delay, request failures, multi-match contention, browser transport and resource limits remain. No one-million-user load benchmark or comparison against Cricbuzz has been verified. The application does not scrape Cricbuzz. This patch does not change prediction settlement rules, points, product images, database records, or authentication.
