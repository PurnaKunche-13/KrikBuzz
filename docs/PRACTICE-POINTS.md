> **v0.16.2 update:** The practice-point balance is now used for product redemption. Public real cricket has no simulator or legacy points display. These historical notes describe earlier releases; the feed still lacks verifiable pre-delivery timing. The current practice game is free, not a verified timed contest or cash wager.

# v0.15.7 — Points balance and prediction history

## Scoring
- Correct practice outcomes earn the displayed 10–60 practice points.
- An incorrect outcome deducts up to **3** points: delta = -min(available, 3). A zero balance stays zero; a two-point balance loses two points. There is no negative carry-over debt. Voided and pending picks do not deduct points.
- Previously settled correct practice picks still contribute to the balance; previously settled incorrect picks that earned zero are not retroactively penalized just by installing this version.
- Provider corrections replace the affected result and recalculate the practice balance, rather than adding another credit. The first settlement time is preserved; ties are resolved by creation time and ID. A correction can change subsequent effective deductions because the history is recalculated in that stable order.
- The original practice table continues to store the nominal result once per immutable pick. The server computes the actual clipped deltas and balance from account-scoped, indexed, ordered results. There is no client-side authoritative calculation. Both card state and history use repeatable-read transactions. The summary endpoint returns paginated history, per-result actual applied points and balance after settlement, match names and stats.
- The simulator's ball and over settlement also applies the capped 3-point penalty using row locks and an actual ledger delta. Admin voiding cannot take the redeemable balance below zero. The new additive migration indexes practice queries and enforces a nonnegative User.points constraint. If a historical redeemable balance is already negative, it is restored to zero with an auditable BALANCE_FLOOR ledger entry.

## Where to see points
Sign in and open a live match. The practice card, main header, Profile and Predictions section display the account's practice balance. The Predictions page lists past practice picks across all matches with actual outcome, earned/deducted points, status and balance after. The history and balance refresh without a page reload. Existing redeemable history remains separate.

**Practice points are not redeemable.** The current Sportmonks integration still has no trustworthy pre-delivery signal. Real-match practice results must not credit the merchandise wallet. The reward store displays redeemable points only, and remains protected against insufficient balances.

## Upgrade and verification
Back up Supabase, keep current credentials and deploy the updated repository. The standard Render startup runs Prisma migrations. No new API secret, service, or worker is required. Verify /api/health reports 0.15.7. In the UI confirm a prediction and review its actual result, profile balance and prediction history. Older correct practice points should appear immediately after upgrade.

Run npm test and npm run test:deployment. After the production API build, npm run test:practice-http exercises real HTTP routing with auth/database doubles. The existing image HTTP test is unchanged. Live database migration and live cloud settlement have not been run against a production account. Practice history aggregation reads the signed-in user's settled rows; very large histories and million-user scale require measured performance and possibly incremental snapshots. Refresh is event-triggered plus polling, not a verified sub-second guarantee.
