# Krikbuzz Live v0.16.2

## Single practice-point balance
The header, profile, prediction panel, wallet API and reward store all use the account's settled real-match practice predictions. Redemptions atomically lock the account and product, check the available practice balance and stock, create an order, decrement stock and record one unique PRACTICE_REDEMPTION ledger debit. Repeated request IDs return the earlier order. A subsequent wrong guess is capped at the available balance after earlier redemptions. If a provider correction invalidates already spent points, future earnings offset the shortfall without creating a negative displayed balance or a monetary debt. Existing legacy balances and orders are preserved but not mixed with practice points; previous legacy redemption debits are not charged against practice history. Demo rewards and matches are not shown in the public UI, and real mode does not start the simulator.

The Sportmonks feed still cannot establish a trusted pre-delivery cutoff. The practice game is free, with non-cash product rewards; do not represent it as a verified timed contest.

## Community
Community posts, shorts, clubs, debates, chats, local listings, polls and comments use the configured AI endpoint. Explicit independent moderation credentials are optional. If the service is unavailable or returns an invalid result, content is saved as pending, not published. The author can see the submission's status. Administrators can approve or reject it via Admin dashboard → Community moderation. Clearly blocked content remains rejected. For existing entries, the migration defaults to approved because they were already published. Private room invitation codes are never sent for moderation.

## Deploy
Back up PostgreSQL and copy the full archive into the existing repository, preserving private config and Git metadata. Deploy with the existing Render service, CRICKET_DATA_MODE=real, and existing Sportmonks and AI credentials. Startup invokes prisma migrate deploy, including the additive CommunityItem status and index migration. No database reset is required. Verify /api/health reports release 0.16.2. Verify an authenticated user's existing practice balance in the store and post a benign community submission. Review pending posts in Admin if the provider is unavailable.

## Validation
Backend unit/controller tests (88), frontend tests (14), deployment-check tests (3), practice wallet and redemption HTTP tests, image HTTP tests, and the 50-client local WebSocket evaluation contract passed using isolated doubles where specified. Next.js production build passed. These checks do not establish the health of the deployed Render service, production database, or external provider credentials.
