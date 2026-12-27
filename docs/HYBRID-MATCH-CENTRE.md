# Hybrid Match Centre — v0.19.2

## Match selection

Keep `CRICKET_DATA_MODE=real` on the current Render service. When the API
reports a real fixture as LIVE with a usable score and a snapshot received
within 90 seconds, the normal match centre chooses it. Scheduled/NS,
completed, paused or stale fixtures do not displace the simulator. A real
match in progress during an interruption may still be displayed; the existing
real-market validation closes unavailable predictions. A fan may deliberately
browse past or scheduled real fixtures from Schedule.

The canonical database match `demo` exists in real and demo mode. It has two
fictional teams, eleven named players per squad, two-over innings, wickets,
extras, a target, commentary, bowling and batting data, boundary and dot totals,
partnerships and over reports. At the end of a game it loops with a new game
number but a monotonically increasing event sequence. This uses the existing
2.7-second scheduled delivery interval and 200-ms worker tick, not a browser
random generator; the cadence is a target, not a measured hosted SLA. Old
in-progress simulator scores with missing historical delivery details may
show incomplete counts until a new game. No previous events are rewritten.

If the API cannot be reached, the existing page and all navigation remain.
The match centre presents a clearly identified cached simulator score or fixed
illustrative scorecard, with **no** fake live updates, user balances, chat or
redemption. The static Ask the Match answers are derived from the displayed
scorecard; browser voice input remains optional. The network status and Retry
control remain visible. Protected actions need a functioning authenticated API;
static fallback is not a replacement for authentication or persistence.

## Prediction modes

| Match | Game | Points |
| --- | --- | --- |
| Verified fresh real live fixture | Third recorded delivery, including wides/no-balls | Existing redeemable practice wallet and outcome-specific points; wrong picks deduct up to 3 points, balance cannot go negative. Provider timing does not establish a verified pre-delivery cutoff. |
| Authoritative simulator, with no fresh real live fixture | Next full over: 0–5, 6–10, 11+ runs | Exact +10, adjacent +3, other 0. Separate non-redeemable match-ranking points per evaluation contract. A completed partial over settles as documented in EVALUATION.md; unplayed overs are void. |
| Offline/preview or historical fixture | Read-only | No submission or points. |

The equivalent legacy next-over API accepts a one-based innings and over
(0 remains a legacy alias for over 1). The new picker also sends the game
number; the server checks the current market, row lock and first-delivery
cutoff, and rejects duplicate picks and new simulator picks when fresh real
cricket is available. Previously accepted picks still settle from persisted
delivery events. The public simulator leaderboard is briefly cached per API
instance. Real reward points, inventory, orders, user entries, authentication,
and the existing admin sections are unchanged.

## Render deployment

- Use the existing repository, Dockerfile and service, without a custom
  website-only command. Keep the Render URL and secrets. Stop your local
  worker when using the same database.
- Keep Supabase transaction pooler port 6543 for DATABASE_URL, session
  pooler port 5432 for DIRECT_URL (or a reachable direct endpoint).
  Follow DATABASE-POOL-RECOVERY.md for EMAXCONNSESSION; do not reset the
  database. The Prisma schema and migrations are unchanged.
- Keep the authorized Sportmonks token for real data. If no token is set,
  the server can still start using the simulator and reports the real feed
  as unconfigured. Supabase OAuth, Redis and database remain required.
- After deploy, inspect /api/health (release 0.19.2), /api/cricket-data/status,
  /api/matches?compact=1, /api/matches/demo and /api/matches/demo/events?tail=1.
  On a healthy service the simulator sequence should increase after a few
  seconds. Check real match auto-selection during a known live fixture.
- Verify sign-in, a valid authenticated next-over pick, correct settlement,
  and real third-ball prediction when available. Confirm admin inventory,
  quiz, clubs and Dream XI in the existing dashboard.
- Keep the previous working ZIP or Git commit for rollback.

The one-service Render topology is a development/small deployment topology.
A one-million-user claim requires horizontally scaled API/WebSocket gateways,
shared Redis, controlled worker ownership, suitable database connections and
a measured load/latency test; this release does not prove that target.
