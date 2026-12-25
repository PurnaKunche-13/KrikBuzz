# Player photographs and filters

Player Management, Squad Management and Dream XI now support independent nationality and role filters. Nationality is a case-insensitive exact country name; role is selected from the existing role list. Filters are applied on the server before pagination. Dream XI remains scoped to the selected squad.

Existing HTTPS photographs and uploaded photos are displayed automatically. Missing or broken photographs show a silhouette, not initials. To populate missing photos, use the existing admin player editor, or import a trusted Sportmonks player export with `fullname`, `country.name` and `image_path` fields (include country data). The importer also accepts `name`, `nationality`, `photoUrl`. It matches exact normalized name and country, skips ambiguous matches, and never overwrites existing photographs.

After installing dependencies and generating Prisma, run from `apps/api` with DATABASE_URL configured:

```
node scripts/import-player-photos.cjs players.json
node scripts/import-player-photos.cjs players.json --apply
```

The first command is a dry run. The second updates missing photos. Use a trusted export and verify photo rights. No database migration is required. No live provider or production database was accessed during this update.
