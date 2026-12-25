// Fail early with a clear error if files from incompatible releases were mixed.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const schema = read('apps/api/prisma/schema.prisma');
const migration = read(
  'apps/api/prisma/migrations/20261225030000_community_games/migration.sql',
);
for (const name of ['DreamRoster', 'QuizQuestion']) {
  assert.match(
    schema,
    new RegExp('\\bmodel\\s+' + name + '\\s*\\{'),
    'Missing Prisma model ' +
      name +
      '; replace the entire source tree with the same release.',
  );
  assert.ok(
    migration.includes('CREATE TABLE "' + name + '"'),
    'Missing migration for ' + name,
  );
}
const cricketMigration = read(
  'apps/api/prisma/migrations/20261225040000_cricket_management/migration.sql',
);
for (const name of [
  'CricketTournament',
  'CricketSeason',
  'CricketTeam',
  'CricketPlayer',
  'CricketSeasonTeam',
  'CricketSquadMember',
  'DreamEvent',
  'DreamEventTeam',
  'DreamEntry',
]) {
  assert.ok(schema.includes('model ' + name + ' {'), 'Missing model ' + name);
  assert.ok(
    cricketMigration.includes('CREATE TABLE "' + name + '"'),
    'Missing migration for ' + name,
  );
}
assert.equal(
  (
    cricketMigration.match(
      /\('cricket-(?:international|franchise|women|domestic)-\d+'/g,
    ) || []
  ).length,
  34,
  'Expected 34 seeded tournaments',
);
assert.doesNotMatch(cricketMigration, /DROP TABLE|DROP COLUMN|TRUNCATE/i);
const version = JSON.parse(read('package.json')).version;
for (const name of [
  'apps/api/package.json',
  'apps/web/package.json',
  'packages/contracts/package.json',
]) {
  assert.equal(JSON.parse(read(name)).version, version, 'Mixed release: ' + name);
}
const lock = JSON.parse(read('package-lock.json'));
for (const key of ['', 'apps/api', 'apps/web', 'packages/contracts'])
  assert.equal(lock.packages[key].version, version, 'Mixed package lock: ' + key);
console.log(
  'Source consistency passed: legacy and cricket catalogue models, additive migration, 34 tournament seeds and workspace versions',
);
