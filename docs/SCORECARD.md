# v0.5 detailed real-data scorecard
Select any match and open Scorecard. Select each innings independently. The score summary includes innings totals, fours, sixes, dots and wickets. Batting: runs, balls, dots, boundaries, strike rate and dismissal where provided. Bowling: overs, maidens, runs, wickets, dots, boundaries conceded, wides, no-balls, economy. Extras and fall of wickets are shown when supplied.
Historical fixture detail requests fetch batting/bowling/lineup/runs/scoreboards first and then balls.score separately. Missing ball data cannot block the official player scorecard. Match status abbreviations NS, Aban., Cancl., Postp. are recognized. No new database schema is required.
All dot statistics use legal deliveries on which the batting team scored zero, including scoreless wickets. Ball-derived statistics are withheld if the delivery feed cannot reconcile to the innings legal-ball count or is missing identifiers/outcomes. The check is not proof of complete delivery coverage; provider corrections and unusual events can limit the data. Unknown fields show —, not 0. Boundary totals are from reconciled official batting scores or complete recognized ball records. A plan or fixture without statistical coverage will still show a missing-data message.
This release uses the existing Supabase, Redis, Google sign-in and points-reward setup. The live credentials are not included.
Provider documentation: https://docs.sportmonks.com/v2/cricket-api/relationships/scoreboards and https://docs.sportmonks.com/v2/cricket-api/statuses-and-definitions.

## v0.6 — mobile match centre
- Match-wide boundary totals and innings breakdown; official batting records are reconciled against runs and extras. If not reconciled, reported boundary counts are labeled as such; missing data is not silently converted to zero.
- Overs tab uses provider delivery IDs and innings/ball labels to show newest-first over cards, bowlers and batters, distinct chips for dot/four/six/wicket/extras, legal balls, over runs and cumulative score. Cumulative totals require contiguous legal overs and reconciliation to the official score and wickets. A partial over report can display known recorded chips without a total.
- Byes and leg byes use their separate fields; wide labels carry their run count; ambiguous no-ball totals remain unknown if the provider lacks explicit fields. Dot balls are legal deliveries with zero team runs.
- Powerplay ranges from pp1/pp2/pp3 and score totals if the supplied delivery feed covers the full range.
- Partnerships with player contributions only when both batter IDs are provided and the innings reconciles. Otherwise, official fall-of-wickets data can show runs between wickets, with unknown pairs clearly labeled. No inferred player identities.
- Mobile bottom nav, compact player-stat rows, responsive cards and swipeable innings/tabs. Desktop retains wider tables. No native app build or device test is claimed.
- No database migration required: existing score JSON stores the added reports; backend refetches details after restart.

## v0.9 two-team summary
The primary match card and schedule/results list display each team's actual innings totals and overs, batting status and the provider match note/result. Multiple innings remain separate. Provider team images are rendered when supplied over HTTPS; otherwise team initials appear. Upcoming or unavailable scores are not converted to fictional numbers. Detailed scorecard and over-by-over tabs are retained.
