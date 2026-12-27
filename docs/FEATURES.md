# Feature tracker — v0.2.0 (source-only release)
The table originated in the historical v0.2.0 source-only release and is retained as a 42-feature scope tracker, not a claim of full production readiness. See [validation history](VALIDATION.md) and [latest local gateway load evidence](LOAD-TEST.md) for measured results.

| # | Approved feature | Source implementation and limitations |
|---|---|---|
|1|Live Scoreboard|Two demo matches, score/rate/wickets and WebSocket updates; official feed still requires licensed provider.|
|2|Ball-by-Ball Commentary|Template text per event, player names, optional async AI commentary.|
|3|Advanced Live Scorecard|Simulated batter/bowler stats, rate, extras, partnership and innings totals; old saved matches may have partial individual stats.|
|4|Ball-by-Ball Replay|Persisted event timeline, recent replay and paged ordered API.|
|5|Missed Ball Recovery|Sequence deduplication and database replay, periodic reconciliation.|
|6|Live Match Simulator|Independent two-over demonstration matches, approximately one ball every three seconds; scheduled one-off games.|
|7|Match Schedule|Upcoming, live, completed fixtures and recent completed-game archive; demo data.|
|8|Match Reminder|Persisted time-based match, toss, XI and innings reminder categories. User chooses time; toss and playing XI not sourced externally.|
|9|Wicket Notifications|Persistent inbox alerts when enabled, optional browser push with VAPID.|
|10|Smart Notifications|Favorite team/player preferences and event-based notifications.|
|11|Live Fan Reaction Meter|Persistent per-fan reaction and periodically refreshed counts.|
|12|Predict the Next Ball|Ball and over prediction windows with +10/-3, history and duplicate protection.|
|13|Crowd Decisions|User-created choice polls, one current vote per user.|
|14|Virtual Stadium|Interactive 2D home/away stand visual, match score and fan reactions; no 3D multiplayer world.|
|15|Create Your Dream XI|Saved custom team with eleven distinct player names; no official roster licensing.|
|16|Fan Leaderboards|Prediction-ledger rankings separate from spendable balances; quiz wins leaderboard.|
|17|Daily Cricket Quiz|Rotating question bank, one response per UTC day.|
|18|Digital Cricket Trophies|Achievement cabinet calculated from prediction and quiz records.|
|19|What-If Simulator|Interactive hypothetical chase and required rate calculator.|
|20|Cricket Identity|Editable bio, favorite team/player and notification preferences.|
|21|Cricket Social Feed|Posts, likes, comments, following feed.|
|22|Cricket Shorts|Direct HTTPS video link posting, video playback, likes and comments; no upload/transcoding.|
|23|Fan Clubs|Create/join clubs and member chat.|
|24|Friend Match Rooms|Private room invitation codes stored hashed; authorized room chat.|
|25|Cricket Debate Arena|Debate topics and threaded comments.|
|26|Fan Chat|Authenticated public and private chat, Redis/Socket.IO invalidation and polling fallback.|
|27|Local Cricket Finder|Community-submitted activities searchable by town/venue text; no map/geolocation provider.|
|28|Cricket AI Analyst|Configured AI provider, grounded score context; deterministic summary without credentials.|
|29|Automatic Ball Commentary|Templates always; optional asynchronous AI annotations when configured. AI latency is separate from live score delivery.|
|30|AI Innings Summary|AI prompt shortcut with current innings context.|
|31|Player Comparison|Compare current simulated batting statistics.|
|32|Personal Cricket Assistant|AI questions with favorite team/player context.|
|33|Ask the Match|AI chat-style question and answer using current score.|
|34|AI Chat Moderation|Configured provider moderation on community writes, basic keyword filter fallback, admin removal.|
|35|Voice Ask the Match|Browser speech-recognition input; browser/microphone permission dependent.|
|36|Voice Commentary|Browser speech synthesis for latest delivery and AI responses.|
|37|Offline Cricket Mode|PWA shell/assets and public score/match cache; no offline social writes, limited recent history.|
|38|Responsive Mobile Experience|Responsive web and optional Android/iOS Expo hybrid WebView client; native push/voice/offline support varies.|
|39|Role-Based Access Control|Fan/admin guards, signed tokens, admin suspension, private room access.|
|40|Prediction Management Engine|Ball and over lifecycle, transactional settlement, ledger and admin review and void with compensating ledger entry. Score outcome correction workflow pending.|
|41|Real-Time Event Infrastructure|Postgres event log, durable outbox, Redis Pub/Sub, room subscriptions and replay. High-scale architecture and load testing remain pending.|
|42|Admin Control Centre|Simulator pause/resume, schedule creation, user suspension, inventory/order management, content removal, audit review and prediction void controls.|
|+|Points reward store|Existing points-only catalogue, stock, orders and atomic ledger deductions. Physical fulfillment remains manual.|

All 42 approved feature areas have corresponding source implementation; several have limited development-stage coverage and require integration work. No claim that the 42 full production feature specifications have passed acceptance testing.

## v0.3 data integration
Sportmonks real mode is default. Real fixtures, provider scores, team and player identities, batting/bowling data, lineup and ball-by-ball events replace generated match data when the provider supplies them. Schedule and live feeds are centrally synchronized. No key or provider outage displays an unavailable status without synthetic fallback. Real predictions are intentionally closed until trusted pre-delivery locking is available; demo prediction code remains opt-in. See REAL-DATA.md.


## v0.4 updates
- 1–4, 7: live/upcoming/past fixture filters, scores per innings, searchable team and venue, real data only in default mode; prior real ball replay retained. Default schedule sync window is 30 days past and future, configurable; provider coverage is not guaranteed.
- 20, 39: Google OAuth via Supabase Auth, verified server-side identities, admin role from server allowlist, suspension enforced. Password sign-in removed. Native mobile OAuth remains pending.
- 42 and rewards: separate /admin route with protected data APIs. Admin-configured fixed point price, inventory, active status, order fulfillment, audit and existing platform controls. Price at redemption recorded; physical shipping remains manual.
- All previous feature modules and limitations remain. Live OAuth/provider tests and production load/latency tests not performed.

## v0.5 scorecard
See docs/SCORECARD.md: innings tabs, detailed official batting/bowling rows, boundary and dot statistics, separate scorecard and ball requests, missing-data handling. All prior project features retained.

## v0.6
Enhanced scorecard, overs, powerplays, fall-of-wicket and partnership reports; mobile-first responsive match centre. Real-data limitations documented in SCORECARD.md. All previously approved scope retained.

## v0.7
Google OAuth and authenticated-page responsiveness improvements; see AUTH-PERFORMANCE.md. All existing feature areas retained.

## v0.8 latency and Google-derived scores
Features 1, 3, 4, 5, 7 and 41: fast timestamped real score snapshot lane, Redis cache/fan-out and durable history reconciliation separated from the presentation path; live data requires licensed compatible provider access. All 42 approved feature entries and reward store are retained with previous completion classifications and limitations. Sub-second production delivery and large-scale concurrency remain unverified.

## v0.9 mobile match summary and admin controls
Features 1, 3, 7, 38, 39 and 42: both-team innings/overs and result summary across live/schedule/Google-derived view; allowlist diagnostics and owner-run administrator setup; modular product/order/platform announcement management, audited mutations and optimistic stock concurrency. Existing classifications remain in force for all 42 features. No previously planned feature is claimed complete merely because management UI exists.

## v0.10
Features 1, 2, 5, 7 and 41 add live match-list broadcasts, recent delivery data, reconnect on visibility change, an authenticated optional push endpoint and local timing tools. Full scorecard details and replay still depend on persisted provider data. Production latency and audience targets remain open.

## v0.11
Live score, live commentary and event infrastructure now separate most headline requests from heavy scorecard downloads. The provider and deployment still determine actual end-to-end latency. See SPEED.md. All prior feature classifications remain unchanged.

## v0.19.2 hybrid match centre
All 42 feature entries and the reward store remain in the project. No historical
feature or user data was deleted. Existing dark/light responsive shell, sidebar,
admin controls, OAuth, and social/game/AI feature modules remain in place.

- 1–7, 12, 16, 38, 40–41: automatic preference for a fresh live Sportmonks
  match, with an always-running, clearly labelled fictional simulator when none
  is available. Detailed simulator statistics, inning/over reports, and the
  existing sequenced event log support the same match centre.
- 12, 40: real third-recorded-delivery practice predictions and the existing
  wallet; simulated next-over contract ranking points are non-redeemable.
- 28–30, 33, 35, 37: match chat, Ask the Match and innings summary panels are
  present in both modes; static preview/offline score answers do not call a
  remote AI or create records. Voice support still depends on the browser.
- 42: canonical simulator appears in existing admin fixture management.
  Production builds, hosted load/latency, provider, OAuth and database
  connectivity must be verified independently; see HYBRID-MATCH-CENTRE.md.

## v0.19.3 admin sign-in
All 42 feature areas and the existing reward store are retained. Feature 39/42: /admin supports both authorized local email/password login and Google OAuth, with the same server-side role/suspension guard. The admin form exposes no signup. No schema changes.

## v0.19.4 administrator credentials

All 42 entries and the reward store remain unchanged. Local admin provisioning now supports environment-driven password synchronization and session revocation, with a shared password visibility toggle for admin/fan sign-in.

## v0.19.4 local gateway performance evidence

Feature 41: 100,000 actual concurrent Socket.IO spectator connections across ten local NestJS gateway processes; all 1,000,000 test score messages arrived in order without duplicate or disconnect errors. The strict sub-second receive gate was missed (P95 11,958 ms, maximum 15,505 ms). This is an isolated score transport benchmark, not verification of real provider delay, full social/AI workloads, production traffic or the million-viewer target. All 42 rows and the reward store are retained.
