> **v0.16.2 update:** The practice-point balance is now used for product redemption. Public real cricket has no simulator or legacy points display. These historical notes describe earlier releases; the feed still lacks verifiable pre-delivery timing. The current practice game is free, not a verified timed contest or cash wager.

# v0.15.0 preview — incomplete, not production-approved
Based on v0.14.2, retaining existing source, schema and deployment configuration. No migration is needed for this limited update. Back up Supabase before any deployment. Do not deploy this preview as a completed prediction release.

Implemented: nine next-ball rewards, zero loss on incorrect predictions, 40 points for correct simulator over predictions, selection and confirmation UI, placement below scoreboard, authenticated wallet summary and recent ledger transactions. Existing unique prediction/ledger constraints and transaction settlement remain in place. Existing historical points are unchanged; pending simulator predictions settle using the new schedule. Real matches remain disabled for reward-bearing predictions because the feed has no trustworthy pre-delivery cutoff. Existing simulator rewards use the existing shared wallet; isolate practice rewards before opening simulator access to the public if real merchandise is available.

Not implemented: new market categories and verified live market adapter, streaks and bonuses, achievement expansion, advanced leaderboard filters/rank, celebration animations, full history filters and pagination, new admin configuration/correction controls, dedicated authenticated prediction socket events, new database models. Wallet totals are gross positive ledger credits, not net earnings; order costs include all stored orders, accuracy is ball-only, recent history limited to 100 rows. UTC periods. Existing admin void behavior and reward accounting require further review before production use.

Validation: standalone scoring assertions and deployment-check unit tests only. Full dependency install/build and browser/database tests were not completed in this environment. Existing test results from earlier releases are not evidence for this release.

To verify locally: npm ci; npm run db:generate; npm test; npm run build; npm run test:deployment. Use existing local configuration and run-app.bat. Do not overwrite .env or reset database. Render instructions remain in START-HERE.md; use a staging service first. No live deployment was performed.

## v0.15.7 scoring update
Incorrect predictions now deduct up to 3 available points with a zero floor. Real-match practice uses its separate balance; redeemable timed markets remain closed without verified cutoffs. See [Practice points](PRACTICE-POINTS.md).
