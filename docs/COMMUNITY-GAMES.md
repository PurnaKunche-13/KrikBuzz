# v0.18.0 — Community and fan zone

Back up the existing PostgreSQL database and deploy using the existing Render Docker service. The new additive migration creates DreamRoster and QuizQuestion; it does not reset users, balances, predictions, rewards, shipments, or community data.

- Polls: separate editable options (2–10), optional multiple answers, change or withdraw votes, live counts and percentages. Each account counts once as a voter. Multiple-answer percentages may exceed 100% in total. Existing pipe-separated polls remain readable.
- Dream XI: choose National/International, IPL or Other, then a team. Only the selected roster's distinct players are eligible; exactly eleven are required. Roster names are sourced from admin-entered squads or the latest available persisted Sportmonks lineup for that team. There are no fabricated current lineups. Admin squads override the matching feed squad. If a competition has no verified lineup, use Admin > Dream XI squads to enter a verified roster (11–60 players).
- Quiz: Admin > Quiz questions publishes, republishes or deletes questions. A single question is active; users can answer once per question. No correct answer is exposed before answering. Previous answers are retained after deletion for trophies. Publish the first question after upgrading. Republished questions do not permit a second answer.
- Fan clubs: 150 practice points atomically deducted from the same redeemable wallet on creation; the owner occupies one of twenty slots. Joining is free, members can leave, only members can read/send club chat. Creator may delete the group, with no fee refund. Existing approved clubs are grandfathered; if already full or over capacity, no additional members may join. Creation retries cannot charge twice.
- Posts, local cricket, polls and club chat publish immediately after basic server-side content checks, independent of AI moderation uptime. This basic filter is not a comprehensive safety classifier; administrators should actively review/remove inappropriate content. Older pending posts remain private until the owner chooses Publish now (existing pending clubs require the 150-point fee), or an administrator approves non-club content. Rejected posts do not automatically publish. Creators may delete their items, including older pending entries, anytime.

## Deployment checks

1. Confirm API health shows release 0.18.0 and combined deployment.
2. Publish a quiz and add a verified IPL or national squad in the admin dashboard.
3. Use separate test accounts to check poll changes, demonstrate a 150-point club debit, join/leave and private member chat, and verify a full club refuses the 21st member.
4. Verify local cricket posts appear immediately, and creator deletion removes them from another signed-in account's feed.
5. Check existing practice wallet, physical reward checkout and order tracking. Use test accounts and test inventory rather than spending actual production users' balances.

External provider rosters depend on available stored feed data and the subscription. Local tests use mocked data, not production credentials.
