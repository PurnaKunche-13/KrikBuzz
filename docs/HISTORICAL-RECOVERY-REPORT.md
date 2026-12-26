# Krikbuzz Live verification candidate

Acceptance remains open. This report supersedes the historical v0.20.0 verification notes in docs/. The new raw evidence is in evidence/. No public site was changed or load tested. No live provider keys were available.

## Results

|Requirement|Implemented|Tested|Passed|Evidence|Remaining limitations|
|---|---|---|---|---|---|
|M1|Yes|HTTP, PostgreSQL, Chromium|Local subset|real, controls, contract|OAuth and complete security review open|
|M2|Yes|Two-over simulation, worker replacement, persistent events|Partial|end2, mig2|Intervals above 3 s occurred|
|M3|Yes|Two local API processes, native WS, Redis, persistent replay|Partial|thirdstage, recover, live|Earlier contention failed deadlines. Public 50-client evaluation pending|
|M4|Yes|Parallel duplicate requests, 9 combinations, browser pick and automatic result|Local subset|unit, real, controls|Full DB matrix and interruption races open|
|M5|Partial|Local blocking, provider outage, simulated classifier and burst|Partial|controls, real, contract|Live model and accepted chat burst across replicas pending|
|M6|Partial|Grounded score and fallback, simulated AI|Partial|br2, unit, end2|Model selects constrained text. Live commentary per delivery unverified|
|M7|Yes|Chromium at 320, 390, 768, 1280, 1600 px|Partial|br2, controls|No horizontal overflow observed. Full keyboard, screen reader and optional navigation coverage open|
|G1|Yes|2 independent gateways, 1 separate worker, Redis 7.2.5, local PostgreSQL 19|Local subset|thirdstage, cpu2|Single host, direct connections. Proxy, broker outage and regional failover unverified|
|G2|Partial|Three fallback highlights, model double|Partial|br2, unit|Live model selection and persistence pending|
|Wicket push|Yes|Source only this run|Open|apps/api/src/notifications.ts|Needs VAPID, HTTPS and real receipt|
|Offline PWA|Yes|Chromium offline reload and return online|Local subset|br2|Physical device install pending|
|Voice|Yes|Rendered button|Open|br2|Speech service and permission paths pending|

## Contract coverage

All routes below use /api except /ws. “Contract” indicates Nest HTTP with doubles. “Stack” means local PostgreSQL and Redis. No remote execution.

|Requirement|Implemented|Tested|Passed|Evidence|Remaining limitations|
|---|---|---|---|---|---|
|GET /health|Yes|Stack|status ok|real|Also returns release and deployment metadata|
|POST /auth/signup|Yes|Stack|201 and duplicate rejection|real|Native email account|
|POST /auth/login|Yes|Stack|Token and wrong password|real|Expired token tested in contract|
|GET /matches|Yes|Stack|demo present in real mode|real|No licensed real feed|
|GET /matches/:id/balls?since=|Yes|Stack|Contiguous history|real|Large cursor ranges need capacity tests|
|POST /matches/:id/predictions|Yes|Stack|Created once, duplicates conflict|real|No unsafe real-feed market|
|GET /matches/:id/leaderboard|Yes|Stack|Ranking updated|controls|Top 100|
|POST /matches/:id/chat|Yes|Stack and contract|422 and outage handling|controls, real, contract|201 and 429 tested with simulated provider|
|POST /matches/:id/ask|Yes|Stack|Stored score|br2|Model unavailable|
|POST /matches/:id/simulate|Yes|Stack and contract|401/403 and admin contract|real, contract|Positive admin path on doubles|
|GET upgrade /ws?matchId=demo&since=|Yes|Stack|Sequenced JSON, score agreement|thirdstage, recover|Public evaluation pending|

## Measured performance

One isolated host, native sockets split evenly between gateways. A single generator measured each event from PostgreSQL BallEvent.createdAt to the Node client message handler using the same host clock. Transaction start precedes commit. The test starts after all replay completion signals. Each row represents ten consecutive live balls. Payload bytes exclude TCP, TLS and WS overhead.

|Clients|Expected / received|Mean ms|p50|p95|p99|max|Late / missing / duplicate / order / mismatch|Payload bytes|
|---:|---:|---:|---:|---:|---:|---:|---|---:|
|50|500 / 500|31.85|29|61|62|67|0 / 0 / 0 / 0 / 0|1157400|
|100|1000 / 1000|99.55|49|398|598|620|0 / 0 / 0 / 0 / 0|2387700|
|1000|10000 / 10000|154.67|127|391|490|500|0 / 0 / 0 / 0 / 0|23230000|

Highest passing sample was 1,000 on loopback. No distributed generators were provisioned. The 16,384 descriptor process limit and shared CPU budget make this host unsuitable for a full distributed ramp. No higher capacity is certified. At 2,323 bytes per ball and a two-second interval, a million subscribers would require roughly 9.3 Gbit/s payload egress alone. Provision separate generator hosts, gateway pools with measured per-node socket and NIC headroom, managed Redis with replica failover, pooled PostgreSQL and monitoring. For each stage use synchronized generators, a common delivery range, per-client receipts and a central comparison against durable events. Test the single hot match before adding partitions. Increase only after the previous stage passes. No sizing guarantee follows from this estimate.

Initial real 50-client test had 50 late messages (maximum estimated 2032 ms). A second instrumented baseline had a 4265 ms interval. After reducing polling and changing the timer, an intermediate run still had 42 late messages. The passing windows do not establish a continuous SLA. Resource contention correlated with failures. Its precise cause remains unresolved. The first 95 stored deliveries spanned four completed matches, with zero checked score inconsistencies, 10 intervals above 3000 ms and one outbox marker over 1 s. See end2 for all intervals and sequence numbers. AI jobs tracked 94 of 95 at that snapshot, with asynchronous scanning and no provider. No actual model responses were claimed.

Process snapshot in cpu2 shows API lifetime CPU 8.6% and 5.3%, RSS 226616 and 120584 KiB, worker CPU 22.7% and RSS 105344 KiB. These are snapshots, not peak utilization. Redis throughput, total database connections, sustained bandwidth, queue drain, memory leaks and full mixed-load latency remain unmeasured.

## Changes and reproduction

The simulator now targets 2 seconds, scans due fixtures every 200 ms, requests outbox publication after a successful commit and retains an independent retry timer. Historical native replay rows carry replay=true. Replay head reads include the client cursor in their cache key. The demo selector omits a stale duplicate score. Optional features remain. Existing additive migrations applied on a fresh isolated database. No existing production data was accessed. Browser evidence is from the original built UI before the label/selector edits. Load stages exercised the revised worker with the previously started gateways. The revised replay code is covered by the separate compiled contract run.

Run the README setup. Use node tests/stages.mjs http://127.0.0.1:4001 http://127.0.0.1:4002 with MAX_CLIENTS=1000 only on an isolated same-clock stack. Use node tests/recovery.mjs http://127.0.0.1:4001 and node tests/endurance.cjs with DATABASE_URL targeting that database. Python Playwright scripts browser.py and controls.py accept a local website URL and CHROME executable path. The latter creates a test account. Tests requiring an external provider or authentication secrets must use staging credentials. Never expose those keys in the web bundle.

## Extended observation

The final database snapshot (evidence/end3) recorded 131 balls, six completed matches, 131 tracked AI jobs, no score mismatches in the checked sums, and 11 intervals above 3000 ms across both worker versions. The longest interval was 4458 ms. Sequence 109 added a 3028 ms breach after the staged run. Reconnect measurements from opening the replacement socket through replay_complete were 113.88 ms for 2 balls after 5 s, 17.68 ms for 11 balls after 30 s and 33.92 ms for 121 balls after 300 s. Evidence includes one worker replacement. Full DB and Redis outage injection, gateway restart with simultaneous reconnects, exhaustive security and accessibility checks, distributed generators and public acceptance remain open.

## Recovery revision — 2026-12-26

Historical benchmark values above remain historical. No new live performance results are claimed. All Render blueprints already had a signing-key declaration; existing services still require manual configuration. Changed the blueprints to request a stable operator-supplied secret and added early launcher validation and Redis ping. Extended the public benchmark to default to 300 balls, wait for replay completion, compare scoreboards and require remote-test authorization. No simulator timing change was made because the runtime dependencies could not be installed and scheduling changes could affect prediction deadlines. The two-hour endurance test, live AI, push, voice, failover and deployed evaluation remain open. No database migrations changed.

New checks: source consistency passed; deployment checker tests 3/3 passed; shell and JavaScript syntax checks passed. Offline npm ci failed ENOTCACHED; online installation did not complete within the available execution window. Production build and full regression suite not rerun. Highest historical verified capacity remains 1,000 local clients, not a production guarantee.
