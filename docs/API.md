# Local API
Base URL http://localhost:4000. JSON bodies. Bearer token in Authorization for protected paths. Supabase Google OAuth obtains access tokens. NestJS validates tokens and determines role using verified Google email and ADMIN_EMAILS. Public match data and leaderboard do not expose email/password hashes.

| Method and route | Authorization | Function |
|---|---|---|
| GET /health | Public | PostgreSQL and Redis health |
| GET /auth/me | Signed in | User, role, balance |
| GET /matches | Public | Demo match list |
| GET /matches/:id | Public | Snapshot, nextBallAt, paused |
| GET /matches/:id/events?after=0 | Public | Up to 200 events in ascending order |
| GET /matches/:id/events?tail=1 | Public | Latest 30 in ascending order |
| POST /predictions | Signed in | {matchId,sequence,outcome}; duplicate/closed -> 409 |
| GET /predictions | Signed in | Latest 100 predictions |
| GET /leaderboard | Public | Top 100 fans by current points |
| GET /rewards | Public | Active catalogue |
| POST /rewards/redeem | Signed in | {rewardId, requestId:UUID, expectedCost, delivery:{recipientName,mobile,alternateMobile?,addressLine1,addressLine2?,landmark?,city,state,postalCode,country}} |
| GET /rewards/orders | Signed in | Redemption history |
| GET /rewards/ledger | Signed in | Points ledger |
| GET /admin/overview | Admin | Recent users, matches, count, catalogue, orders |
| PUT /admin/matches/:id | Admin | {paused:boolean} |
| POST /admin/rewards | Admin | {name,description,cost,stock,active} |
| PUT /admin/rewards/:id | Admin | Same body |
| PUT /admin/orders/:id | Admin | {version,status,courier,trackingNumber,shipmentNote}; current or next delivery stage only |

Socket.IO: connect to API base, emit watch with {matchId}, await acknowledgement, then receive ball events with {id,matchId,sequence,outcome,score,createdAt}. On reconnect join again and GET events after last applied sequence. Ignore duplicates and recover gaps before applying later events. Continue paging at 200 results. For first load fetch snapshot and latest history, then reconcile. Poll snapshots to reflect admin pause/resume. JWT is not required for public match streaming; signed-in writes are REST only.

Outcomes: DOT, ONE, TWO, THREE, FOUR, SIX, WICKET, WIDE, NO_BALL.

### v0.8
- Socket.IO watch acknowledgement may include a recent fast real cricket snapshot; score-update delivers the newest provider headline, not a sequenced ball event. Ball events retain their existing per-match sequencing.
- GET /cricket-data/status includes providerFetchMs, dispatchMs, pendingPersistence and error status fields.

## v0.9
- GET /auth/admin-access: own authenticated account's role and access diagnostic; no administrator allowlist contents.
- POST /admin/rewards: create product (optional category and HTTPS imageUrl). PUT /admin/rewards/:id requires current version; stale versions return 409. Redemptions increment product version.
- GET and PUT /admin/platform-update: read/save the public release note/title/active state (ADMIN only). GET /platform/update provides the published announcement without credentials.

See [reward delivery](REWARD-DELIVERY.md) for checkout validation, estimate and shipment status fields.
