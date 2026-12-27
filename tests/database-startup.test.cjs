const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  runtimeDatabaseUrl,
  migrationDatabaseUrl,
} = require('../apps/api/scripts/database-urls.cjs');
const { migrate } = require('../apps/api/scripts/migrate-deploy.cjs');

const host = 'aws-0-eu-west-1.pooler.supabase.com';
const old =
  'postgresql://postgres.project:pass%40word@' +
  host +
  ':5432/postgres?schema=public&connection_limit=15&sslmode=require';

test('legacy Supabase session runtime switches to transaction mode and bounds its pool', () => {
  const url = new URL(runtimeDatabaseUrl(old));
  assert.equal(url.port, '6543');
  assert.equal(url.hostname, host);
  assert.equal(url.password, 'pass%40word');
  assert.equal(url.searchParams.get('pgbouncer'), 'true');
  assert.equal(url.searchParams.get('connection_limit'), '3');
  assert.equal(url.searchParams.get('schema'), 'public');
  assert.equal(url.searchParams.get('sslmode'), 'require');
});

test('already pooled URI is idempotent and keeps lower connection limit', () => {
  const value = old.replace(':5432', ':6543').replace('connection_limit=15', 'connection_limit=1');
  const result = runtimeDatabaseUrl(value);
  assert.equal(runtimeDatabaseUrl(result), result);
  assert.equal(new URL(result).searchParams.get('connection_limit'), '1');
});

test('migration uses a session URI derived from transaction mode when DIRECT_URL is absent', () => {
  const pooled = runtimeDatabaseUrl(old);
  const url = new URL(migrationDatabaseUrl({ DATABASE_URL: pooled }));
  assert.equal(url.port, '5432');
  assert.equal(url.password, 'pass%40word');
  assert.equal(url.searchParams.has('pgbouncer'), false);
  assert.equal(url.searchParams.get('connection_limit'), '1');
  assert.equal(url.searchParams.get('schema'), 'public');
});

test('explicit direct migration URI is preserved and capped', () => {
  const direct = 'postgresql://postgres:pass%40word@db.project.supabase.co:5432/postgres?schema=public';
  const url = new URL(migrationDatabaseUrl({ DATABASE_URL: old, DIRECT_URL: direct }));
  assert.equal(url.hostname, 'db.project.supabase.co');
  assert.equal(url.port, '5432');
  assert.equal(url.searchParams.get('connection_limit'), '1');
  assert.equal(url.searchParams.get('sslmode'), 'require');
});

test('reject explicitly transaction-mode migration or different schema', () => {
  assert.throws(() => migrationDatabaseUrl({
    DATABASE_URL: old, DIRECT_URL: old.replace(':5432', ':6543'),
  }), /DIRECT_URL/);
  assert.throws(() => migrationDatabaseUrl({
    DATABASE_URL: old, DIRECT_URL: old.replace('schema=public', 'schema=other'),
  }), /same database and schema/);
});

test('local PostgreSQL does not change host, port, schema or an explicit runtime pool size', () => {
  const source = 'postgresql://local:pw@localhost:5432/db?schema=private&connection_limit=7';
  const runtime = new URL(runtimeDatabaseUrl(source));
  assert.equal(runtime.port, '5432');
  assert.equal(runtime.searchParams.get('connection_limit'), '7');
  assert.equal(runtime.searchParams.has('pgbouncer'), false);
  assert.equal(new URL(migrationDatabaseUrl({ DATABASE_URL: source })).searchParams.get('schema'), 'private');
});

test('session connection exhaustion retries and does not mutate application configuration', async () => {
  const env = { DATABASE_URL: runtimeDatabaseUrl(old) };
  const attempts = [];
  const waits = [];
  await migrate(
    env,
    (child) => {
      attempts.push(child);
      return attempts.length < 3
        ? { status: 1, stderr: 'FATAL: (EMAXCONNSESSION) max clients reached' }
        : { status: 0, stdout: 'No pending migrations' };
    },
    async (ms) => { waits.push(ms); },
    { log() {}, warn() {} },
  );
  assert.equal(attempts.length, 3);
  assert.deepEqual(waits, [5000, 10000]);
  assert.equal(new URL(env.DATABASE_URL).port, '6543');
  assert.ok(attempts.every((child) => new URL(child.DATABASE_URL).port === '5432'));
});

test('persistent exhaustion stops after four attempts and redacts credentials', async () => {
  const messages = [];
  const waits = [];
  let count = 0;
  await assert.rejects(
    migrate(
      { DATABASE_URL: old },
      () => {
        count++;
        return { status: 1, stderr: 'EMAXCONNSESSION ' + old };
      },
      async (ms) => { waits.push(ms); },
      { log: (value) => messages.push(value), warn: (value) => messages.push(value) },
    ),
    /session pool remains full/,
  );
  assert.equal(count, 4);
  assert.deepEqual(waits, [5000, 10000, 20000]);
  assert.doesNotMatch(messages.join(' '), /pass%40word/);
});

test('actual migration error never retries or starts an incompatible database', async () => {
  let count = 0;
  await assert.rejects(
    migrate(
      { DATABASE_URL: old },
      () => {
        count++;
        return { status: 1, stderr: 'P3018 migration failed EMAXCONNSESSION' };
      },
      async () => assert.fail('must not retry a failed migration'),
      { log() {}, warn() {} },
    ),
    /migration failed/,
  );
  assert.equal(count, 1);
});

test('all production migration launch paths use the session-aware runner', () => {
  for (const file of [
    'Dockerfile', 'infra/single-site.sh', 'render-trial.yaml',
    'render-backend.yaml', 'render-split.yaml',
  ]) {
    const content = fs.readFileSync(file, 'utf8');
    assert.match(content, /node scripts\/migrate-deploy\.cjs/, file);
    assert.doesNotMatch(content, /prisma migrate deploy/, file);
  }
  assert.match(fs.readFileSync('compose.yaml', 'utf8'), /DIRECT_URL:/);
});
