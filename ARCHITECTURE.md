# Krikbuzz Live architecture

## Runtime topology
The combined Render service is the initial deployment; `compose.evaluation.yaml` defines the separate two-gateway topology. The latter is not certified for this release.

```mermaid
flowchart TD
  C[Mobile-first Next.js client] --> L[HTTPS load balancer]
  L --> A[API and WS gateway 1]
  L --> B[API and WS gateway 2]
  A <--> R[Redis Pub/Sub]
  B <--> R
  A --> P[(PostgreSQL)]
  B --> P
  S[Simulator worker] --> P
  S --> R
  P --> W[AI and prediction background processing]
  W --> P
  W --> R
  W --> N[Notification processing]
```
Worker boxes represent logical responsibilities, not necessarily separate processes. Combined mode runs them in one process.

## Data model
The authoritative schema is `apps/api/prisma/schema.prisma`. User has unique email, password hash and FAN/ADMIN role. Match stores team names and state. BallEvent references Match and has a unique `(matchId, sequence)` constraint and a creation-time index; JSON score holds delivery snapshots and player statistics. MatchOverPick holds evaluator predictions; MatchChat holds chat; ContractAIJob tracks asynchronous AI work; AICommentary stores commentary; FanPushSubscription stores push subscriptions. Match cycle, innings, player and partnership state are represented in score snapshots rather than normalized roster tables for demo. Historical optional models remain for non-destructive compatibility. See schema for exact fields and constraints.

## Event lifecycle and recovery
Simulator commits sequenced events to PostgreSQL before publication. Redis distributes events to gateway subscriptions; native hub sends JSON to match subscribers. Clients reconnect with `since` cursor, replay durable history and buffer live arrivals; sequence checks protect against duplicates and gaps. See `live.ts`, `native-hub.ts`, `match-contract.ts`. Redis is not durable history. AI, prediction and notification work is intended to run outside the critical score path. Provider failure must not prevent persisted score display.

## Connection management
Runtime uses transaction pooling (6543) with connection_limit=2 per process; migrations use DIRECT_URL (5432) with one connection. A single injected Db provider is reused per Nest application context and disconnected on shutdown. Startup retries transient connection failures with bounded exponential backoff. Two gateways and one worker imply up to six runtime client connections plus migration connection; other services and pooler backend limits must be budgeted separately. Run migrations once in pre-deploy, not per replica. Paid always-on Render service is proposed because sleeping services cannot satisfy continuous simulation.

## AI and trade-offs
`contract-ai.ts` and `ai-commentary.ts` use stored facts and asynchronous jobs; deterministic fallback is not LLM evidence. Moderation should fail closed. PostgreSQL provides transactional constraints; Redis Pub/Sub offers low latency but no durable replay, unlike a durable broker. WebSockets avoid frequent polling but require connection lifecycle management. Simulation removes external feed delays. Immediate factual commentary is useful while AI is pending. Multi-instance deployment adds operational cost but isolates workloads. Durable commit before publication favors consistency at a latency cost.

## Scaling (design estimates only)
At 100,000 fans, socket memory, egress, serialization and reconnect bursts are likely bottlenecks. At one million, assuming 1 KB per event every two seconds, payload egress alone is roughly 500 MB/s (4 Gbit/s), excluding TLS and overhead. At an assumed 10,000 sockets per gateway, at least 100 gateways plus headroom would be needed; actual capacity must be measured. Regional gateways, load balancers, shared broker distribution, bounded send buffers, jittered reconnect, cached snapshots, database pooling and distributed load generators are necessary. AI quotas depend on delivery and chat rate, not just socket count. No current-release capacity or cost is certified; obtain infrastructure quotes after profiling. Historical 1,000-client loopback tests do not establish current capacity.
