**v0.15.8 update:** See [current live latency and Render settings](LIVE-LATENCY-V158.md) for the latest active, idle and fallback polling behavior. The notes below describe earlier releases.

# Live score speed in v0.11

Stop the old app, extract the ZIP, and copy the old private .env into the project folder. If you know the permitted request volume and frequency, run configure-live-speed.bat. Enter the share of your hourly allowance available exclusively to this installation, and the minimum polling interval permitted in milliseconds. Run run-app.bat. An existing value such as 10000 in .env is retained unless you change it. Without a verified quota, keep the default 2500 ms and 1800 calls per hour if your plan supports them. The helper does not check or purchase an entitlement. Account for other consumers, daily limits, burst limits and provider caching.

The effective interval is at least 250 ms and reserves at least 15 percent of the configured hourly allowance for additional requests. For example 9000 calls/hour with a permitted 500 ms minimum gives 500 ms between scheduled polls, up to 7200 scheduled requests/hour. With 1800 calls/hour the fastest setting is 2353 ms. Lowering this setting does not make the source publish earlier. Limits are local to a single ingestion process and reset on restart. Do not run multiple polling replicas on one allocation. HTTP 429 causes a shared cooldown.

The scheduled request normally loads teams, innings totals, venue and league. A changed score is published before the optional detailed request begins. The remaining allowance is split 70 percent for live details and the rest for fixture archives. If the live detail allocation is used up, a periodic scheduled request can include full details. Player tables, extras, ball chips, commentary and history may appear later. A mismatched detail response is discarded and retried. Late provider corrections to the headline are still accepted. Very small archive budgets can delay schedule or historical imports. Repeated restart or excessive manual changes can exhaust external limits.

Open http://localhost:4000/cricket-data/status and inspect pollMs, providerFetchMs, detailFetchMs, dispatchMs, callsLastHour, hourlyBudget, detailError, backgroundError and pendingPersistence. Expand the timing line in a live match for the estimated delivery time. Provider fetch is request duration, not the time elapsed since the physical delivery. A fast fetch may still contain an old score. See DELIVERY.md for the existing optional push endpoint and monitoring tools. No Cricbuzz data is scraped or included. A licensed push service needs its own adapter and credentials before activation. Leave PUSH_MATCH_IDS empty unless the sender is active.

Reference material
- https://www.sportmonks.com/faq/
- https://www.cricbuzz.com/info/terms
