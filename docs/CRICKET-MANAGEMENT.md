# Krikbuzz Live v0.19.0 — Cricket Management and Dream XI

## Upgrade

Back up the existing PostgreSQL database and deploy the entire matching source ZIP, retaining your existing environment variables. Do not mix files from older releases or reset production data. The combined Render startup and standalone API Docker startup both run Prisma's `migrate deploy` before accepting requests. The new migration is `20261225040000_cricket_management`.

The migration adds new catalogue and event tables, constraints and 34 initial tournament names in the four requested categories, including women's competitions and domestic leagues. It does not delete or overwrite legacy `DreamRoster`, `CommunityItem`, users, ledger, reward, prediction or live-score data. All tournament rows start active; a tournament without a season or published event has no selectable event. No season dates, squads, logos, player details or match statistics are invented. Formats for competitions such as the Asia Cup and bilateral series can be edited by administrators.

The old roster administrator tool remains under **Legacy Dream XI squads** for backward compatibility. Old user-created Dream XI teams appear separately in the new user's history, with the former owner's delete action retained. Generic legacy rosters lack verified season identity, so they are not automatically mapped to a specific season. Register or import their verified players and assign them to the correct season.

## Administrative workflow

1. **Tournament Management**: edit seeded tournaments or create new ones, set category and format, upload a logo, set dates and activate/deactivate. Archive preserves all related seasons. Delete is limited to tournaments without a season. Restore archived tournaments as inactive, then activate explicitly.
2. **Season Management**: choose tournament, year, display name, start/end dates and status. Add registered participating teams. Completed seasons are read-only for membership changes. Do not reopen a completed season; create a new season instead.
3. **Team Management**: register teams and logos; use Seasons & squads to assign them across tournaments and seasons. Archive only after removing current assignments in open seasons.
4. **Player Management**: register players and roles, availability, photographs, archive or delete unreferenced players. Assign directly to a season team or import a verified CSV (1–500 rows). Columns: `name,nationality,role,availability,photoUrl`. The last two are optional. Roles BATTER, BOWLER, ALL_ROUNDER, WICKETKEEPER or human-readable equivalents. Availability AVAILABLE, INJURED, UNAVAILABLE. CSV preview does not save anything until Import is confirmed. Duplicate rows and existing name/nationality/role matches are rejected. Individual players with equal names can be registered separately.
5. **Squad Management**: select Category → Tournament → Season → Team, then select registered players or register new ones. Select transfer only when moving a player between teams in the same season. A transfer closes the old membership and creates a new record; other seasons and saved entries remain unchanged.
6. **Dream XI Management**: choose season and participating teams, name, description, minimum/maximum (up to 11), maximum per team, captain/vice requirements and deadline. Create draft; publish once enough eligible players are assigned. Published rules cannot be edited. Lock to stop submissions early; deadline is enforced server-side. Reopen with a new future deadline, clearing staged awards only. Cancel retains entries. When locked or expired, open Entries / results, stage an integer award (0–10,000) for each entry, including zero, then publish results. One transaction finalizes the event and credits the same redeemable practice wallet. Repeated publication cannot credit the same entry twice. Awards are decided by the administrator; there is no automatic live-match scoring algorithm in this release.

All writes use existing AuthGuard with admin role checks, Zod validation, transaction locking and audit rows. Public APIs hide inactive/archived tournaments and closed events; season teams are scoped through participation records. Public users can browse squads; sign-in is required to submit. One entry per user/event can be updated before deadline. Each submission stores player names, team identities, rules, captain/vice and tournament/season names as a snapshot. A later squad or catalogue change does not rewrite that snapshot. Staged awards are private until final publication. User entries appear in My Dream XI entries, and published results update the existing wallet.

User and admin cricket sections use the existing dark palette, with a persisted light/dark module toggle. No change to the rest of the site's theme. Catalogue selections refresh approximately every 12 seconds and on browser focus, or manually with Refresh. Logos and player photos reuse the existing optimized, database-backed image upload service (JPG, PNG, WebP or HTTPS URL).

## API overview

Public: GET /cricket/tournaments, /cricket/seasons?tournamentId=, /cricket/participations?seasonId=, /cricket/squads?participationId=, /cricket/events?seasonId=, /cricket/events/:id. Authenticated GET/POST /cricket/entries.

Admin: /admin/cricket/overview, tournaments, seasons, teams, players, participations, squads, events, entries; search/filter/pagination query parameters on list routes; POST create, PUT edit, DELETE remove, POST archive/status/actions as applicable. POST /admin/cricket/players/import, POST /admin/cricket/events/:id/status, PUT /admin/cricket/entries/:id/award, POST /admin/cricket/events/:id/results. Existing admin image upload: POST /admin/reward-image. In combined deployment prefix these routes with /api.

## Verification

```bash
npm ci
npm run check:source
npm run build
npm test
npm run test:web
npm run test:cricket-http
npm run test:cricket-ui
npm run test:community-http
npm run test:community-ui
npm run test:sidebar
npm run test:practice-http
npm run test:delivery-ui
npm run test:reward-image-http
npm run test:deployment
npm run test:contract
npm run format:check
```

`test:cricket-http` exercises real Nest HTTP controllers and role guards using relational test doubles by default. It can also run against real PostgreSQL: create a separate empty disposable **test database**, never use a production database, then set `CRICKET_TEST_DATABASE_URL` and explicitly set `CRICKET_TEST_ALLOW_MIGRATIONS=yes` before executing `npm run test:cricket-http`. This applies all Prisma migrations and checks the 34 seed IDs, CRUD, permissions, snapshot and wallet behavior using actual Prisma. Test rows intentionally remain in that disposable database; discard the whole database afterward. No production credentials are required by default.

Verify deployed `/api/health` shows release 0.19.0 and log output includes successful Prisma migration. Then create a season, teams, players and a draft event, publish and submit using an ordinary signed-in test user. Test a transfer and publish one zero/small-point result before opening the workflow to users.
