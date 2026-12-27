# Score fan-out benchmark: reproducible local evidence

This release includes a local load generator for the exact compiled NestJS
`LiveGateway` used by the main live-match screen. It opens real TCP connections,
performs the RFC 6455 upgrade, speaks Engine.IO v4 / Socket.IO, and calls the
production `score-list` and `watch` handlers. Every client subscribes to **both**
rooms (a worst-case popular single match; Socket.IO must deliver only one
copy even when a client belongs to both). No logical spectator objects are
counted as network connections.

## Reproduce

Use a dedicated Linux host or WSL2 environment with Node 22+, Python 3.9+
(standard library only), sufficient RAM, CPU, local ephemeral ports and open
file descriptors. No paid API keys, production database, Redis, OAuth accounts,
or external host are required. The script only binds to 127.0.0.1.

```bash
npm ci
npm run build -w @krikbuzz/api

# Small functional pilot
npm run test:score-load -- --clients 1000 --shards 1 --updates 3

# Full local audience test. Reserve resources; do not run on a production web service.
npm run test:score-load -- --clients 100000 --shards 10 --updates 10 \
  --interval-ms 3000 --batch 512 --timeout-ms 900000 \
  --out docs/benchmarks/score-load-100000-reproduction.json

# Strict verification of the published report (nonzero if the latency gate was missed)
npm run check:score-load
# To independently verify the measurement arithmetic even if latency missed:
npm run check:score-load -- --allow-missed-latency
```

Ten local Nest gateway replicas are separate OS processes listening on different
local ports; ten Python processes generate the clients (10,000 per gateway).
Each process has fewer sockets than the configured 12,000 ceiling. The exact
resources needed depend on your OS and workload; the benchmark reports RAM,
CPU count, runtime versions, gateway RSS, client peak RSS and open-file limit.
Avoid deploying this harness or starting it on a free Render instance.

## Measurement and acceptance criteria

1. Ramp in bounded batches; keep already-connected clients open. Check all
   independently acknowledged subscriptions and server-side counts before
   dispatching. Every connection is kept alive using the actual Engine.IO
   heartbeat, with no auto-reconnect or replacement.
2. Generate a deterministic approximately 1.1 KB cricket headline snapshot.
   It carries a monotonic feed revision and actual valid score-shaped fields.
   Synthetic input is explicitly labelled; no real sport outcome is fabricated.
3. Stamp the event in the publisher just before IPC dispatch to **all** local
   gateway processes. Invoke the real production method `scoreChanged` on
   each. Receivers timestamp full frame receipt; timestamps use the same local
   host clock. Latencies are rounded **up** to the nearest millisecond.
4. Verify each client receives exactly one consistent full packet per revision,
   in sequence. Record raw per-shard integer latency histograms and connection
   errors. Both match and score-list subscriptions must have the expected
   cardinality before, during and after the run.
5. Target three-second publishing cadence; the harness waits until the
   previous round finishes. If that takes longer than three seconds, the
   actual publisher timestamp interval is reported instead of pretending that
   the target cadence was maintained.
6. Strict success means every expected client and delivery is present, every
   stored sample is below 1,000 ms, zero disconnects/errors. A single late
   sample fails the latency gate. The JSON records `passed`, raw histograms,
   source SHA-256 hashes and environment. The independent checker recomputes
   percentiles, counts, target status and validates current source hashes.

## What this test includes and excludes

Includes real local TCP/WebSocket framing, Socket.IO room union, production
Nest subscription handlers and gateway score emission, cross-process dispatch,
receiver processing and latency at the complete-frame boundary.

Does not include the actual Redis broker (parent IPC stands in for the broker
handoff), real PostgreSQL reads/writes (a disposable match lookup double),
Sportmonks upstream publication delay or polling, TLS, internet/mobile
transit, browser rendering, REST reconnect storms, predictions, chat activity,
AI provider cost/latency, authenticated user sessions or a long soak test.
It is a **connected spectator transport benchmark**, not proof that 100,000
people can concurrently exercise all platform features. Test the whole live
stack and isolate upstream vs delivery delay before claiming an SLA.

## Deployment architecture and scale-out

The combined default Render service is a single process fleet on a single
instance. It is not the ten-gateway benchmark topology. The split deployment
supports Redis-based distribution from the active feed ingester to gateway
replicas, bounded public match reads and durable PostgreSQL replay. A production
100k audience requires sufficient gateway replicas, load-balancer WebSocket
support, socket/file descriptor quotas, ingress/egress capacity, Redis
capacity, database pool limits and separately measured recovery, AI and
settlement workloads. For approximately 1.1 KB of payload per update, 100,000
receivers require roughly 110 MB of payload per update (about 880 Mbit/s if
delivered in one second), before framing, TLS and network overhead. The
million-user aspiration remains unverified.

## Evidence

The measured JSON files under [benchmarks/](benchmarks/) are machine-generated
test output and include exact scope and timing. Earlier pilot measurements
are retained as history and can differ in harness hashes after progress-reporting
improvements. Use the published result summary below rather than guessing from
a successful build or extrapolating a smaller test.


| Concurrent WebSocket clients | Gateway processes | Score deliveries | P50 | P95 | P99 | Max | All receipts <1s | Evidence |
|---:|---:|---:|---:|---:|---:|---:|:---:|---|
| 1,000 | 1 | 3,000/3,000 | 49 ms | 268 ms | 287 ms | 294 ms | PASS | [JSON](benchmarks/pilot-1000.json) |
| 20,000 | 4 | 60,000/60,000 | 619 ms | 1,286 ms | 1,434 ms | 1,528 ms | NOT MET | [JSON](benchmarks/pilot-20000.json) |
| 100,000 | 10 | 1,000,000/1,000,000 | 1,893 ms | 11,958 ms | 14,816 ms | 15,505 ms | NOT MET | [JSON](benchmarks/score-load-100000.json) |

The 100,000-client run on 27 December 2026 connected all ten 10,000-client
rooms and delivered 1,000,000/1,000,000 messages without ordering, duplication,
payload or disconnect errors. 297,067 (29.71%) receipts were below
1,000 ms; 702,933 were not. The worst receipt was
15,505 ms. Thus the 100k connection/delivery completeness gate
passed and the one-second gate failed. The recorded cadence also missed the
three-second target on several rounds. The fastest full-audience round had
p95 916 ms and max 1,078 ms; this isolated round
must not be presented as a sustained result.

The report logs all rounds, not just the best ones. Total test time was
236.9s, including 181.4s to reach the audience barrier.
Gateway aggregate final RSS was 6.25 GiB, excluding the load clients and
kernel memory. The raw terminal transcript is [available here](benchmarks/score-load-100000.txt).
