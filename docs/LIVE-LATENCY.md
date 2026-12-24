**v0.15.8 update:** See [current live latency and Render settings](LIVE-LATENCY-V158.md) for the latest active, idle and fallback polling behavior. The notes below describe earlier releases.

Current v0.10 settings supersede the older polling floor and display notes below. See DELIVERY.md.

# Live delivery and latency — v0.8
The engineering target is **under 1 second after the cricket provider event arrives at the backend**, not after a ball is bowled. Actual performance depends on provider publication, network, API computation, polling, Redis, browser and device. This release does not verify the service against a live match or large audience.

## Pipeline
- Independent live poll loop (default 2,500 ms, floor 2,000 ms) and background schedule/detail loop. A slow request is not overlapped.
- Lightweight provider headline snapshots are timestamped on receipt, published atomically with a 120-second Redis latest-score cache, and delivered to the match Socket.IO room immediately. No Prisma transaction or AI task blocks that publication. Each received poll may publish even if the score is unchanged.
- Full statistics, stable provider delivery IDs, outbox and sequence are persisted asynchronously. Identical live responses avoid repeated database imports. The client does not overwrite a newer headline when old REST data arrives; the durable cursor stays independent. The detailed scorecard may lag temporarily; this is labelled, not estimated.
- On reconnect, the match room supplies the cached headline, and durable history is recovered by REST cursor. Redis pub/sub is not a durable event log: headlines are replaceable snapshots, database records are the replay source. A process crash before commit or provider omitting balls can lose unrecoverable history; subsequent full provider snapshots may recover it. On database backlog the headline continues and later snapshots are retried.
- REST details/replay refresh every ~5s while connected; fallback ~1.5s when disconnected. These intervals do not gate fast score messages.
- The display shows approximate receive-to-Redis time and browser receipt estimate (clock-dependent); it does not measure the time from the physical ball. The status endpoint also reports provider fetch duration and backlog.
- In your existing .env change SPORTMONKS_POLL_MS=10000 to 2500. New .env example defaults to 2500. Set SPORTMONKS_MAX_CALLS_PER_HOUR only after verifying your plan. A 2.5s interval consumes up to 1,440 live requests/hour before background calls/retries. A 1s interval would consume up to 3,600/hour before other requests. The process-local budget defaults to 1,800 calls/hour, with a small reserved live allocation and 429 cooldown. Do not exceed your plan. Deploy one ingester for this implementation; a multi-ingester distributed rate limiter and leader election remain necessary.
- For true push, procure a licensed cricket provider with a WebSocket/event feed, ball and correction IDs, full scorecard coverage and a verified freshness SLA. Then connect its messages to the headline lane and durable ordered import. No such credentials or push adapter have been verified here.
- Multi-region load, one million concurrent users, end-to-end p95/p99, failover, and long outage recovery require separate load and failure testing. No guaranteed performance is claimed.
