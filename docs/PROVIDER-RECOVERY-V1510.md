# v0.15.10 provider recovery

## Observed issue

The deployed status endpoint on 24 December 2026 reported a configured Sportmonks provider, one previously identified live match, an earlier successful sync, discovery HTTP 400 and separate fixture detail HTTP 400. The running API could not refresh the live score. This is distinct from the healthy application server or the prediction layout.

Sportmonks Cricket API v2 documents the `/fixtures` endpoint, `filter[starts_between]`, `page` and the `localteam,visitorteam,runs` relations. It also documents individual fixture access at `/fixtures/{ID}`.

- https://docs.sportmonks.com/v2/cricket-api/our-api/fixtures/get-all-fixtures
- https://docs.sportmonks.com/v2/cricket-api/our-api/fixtures/get-fixture-by-id

The exact provider-side reason for rejecting the deployed request could not be verified from its public status; the raw response is intentionally never exposed.

## Recovery

- The first fixture page uses the documented default. Subsequent pages explicitly include the page number.
- Expanded discovery and individual fixture requests retry using essential team and score relations on parameter rejection. The smaller request is remembered for that process.
- If the full date-window discovery fails, the worker polls known fixture IDs directly, including recent previously live IDs restored from the database after a restart. Only a verified provider response can refresh a score.
- With no known candidates, a bounded shorter date window may find an active match. It is not a complete discovery.
- If large scorecard requests fail, card and delivery data are requested separately using smaller relation sets. Data from different score snapshots is not combined; retries are throttled.
- HTTP 400 responses explicitly indicating quota, invalid token or subscription failures do not cause parameter-fallback loops. Request limits and backoff remain in force.
- If all endpoints reject the requests, existing data remains cached and the feed remains degraded.

## Verify after deploying

1. Deploy v0.15.10 to the existing Render service. No new migration, database reset, API token change or environment variable is required.
2. Open https://krikbuzz-yidd.onrender.com/api/health. Verify release `0.15.10`.
3. Open https://krikbuzz-yidd.onrender.com/api/cricket-data/status. A fresh `lastSuccess` and `health: connected` mean a provider request has succeeded. With `liveDiscoveryComplete: false` and `discoveryError`, only verified known-match updates are available; `liveCount: null` indicates that the full live count is unknown.
4. Check `deliveryError`, `detailError`, `fixtureListIncludes`, `fixtureHeadlineIncludes` and `backgroundError` if individual data or schedules remain unavailable. Monitor Render logs without sharing private API tokens.
5. If `health: degraded` persists after the new release, check your Sportmonks subscription and endpoint access in your own dashboard, and contact Sportmonks with the endpoint, HTTP code and timestamp (not your API token). No fallback can supply correct live scores if the provider refuses all requests.

Use the existing `npm run format` / `npm run format:check` for code. The previous responsive prediction layout and practice points rules are unchanged.

The recovery tests simulate valid responses, 400s, authentication failures, quota errors, partial discovery and separate detail responses. A live authenticated provider test requires the existing deployed Sportmonks credentials.
