// Never skip migrations, reset the database, or retry a failed migration statement.
const { spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const path = require('node:path');
const { migrationDatabaseUrl } = require('./database-urls.cjs');

function sessionCapacityFailure(output) {
  return (
    /EMAXCONNSESSION/i.test(output) &&
    !/P3018|P3009|migration failed|failed to apply/i.test(output)
  );
}

function safeOutput(output, secrets) {
  let text = String(output || '');
  for (const secret of secrets) {
    if (!secret) continue;
    text = text.split(secret).join('[database connection redacted]');
  }
  return text.replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, '[database connection redacted]');
}

async function migrate(env, run, wait = delay, log = console) {
  const migrationUrl = migrationDatabaseUrl(env);
  const migrationEnv = { ...env, DATABASE_URL: migrationUrl };
  const secrets = [migrationUrl, env.DATABASE_URL, env.DIRECT_URL];
  const backoff = [5000, 10000, 20000];
  for (let attempt = 0; ; attempt++) {
    log.log('Prisma migration attempt ' + (attempt + 1) + '/4 (session/direct connection)');
    const result = run(migrationEnv);
    const output = String(result.stdout || '') + '\n' + String(result.stderr || '');
    if (output.trim()) log.log(safeOutput(output.trim(), secrets));
    if (result.status === 0 && !result.error) return;
    if (result.error) throw new Error('Prisma migration command could not finish');
    if (!sessionCapacityFailure(output)) {
      throw new Error('Prisma migration failed; inspect the error above before redeploying');
    }
    if (attempt >= backoff.length) {
      throw new Error(
        'Supabase session pool remains full. Stop unused database clients and old services, ' +
          'or configure a reachable DIRECT_URL; then redeploy. No migrations were bypassed.',
      );
    }
    log.warn('Supabase session pool is full; retrying in ' + backoff[attempt] / 1000 + 's');
    await wait(backoff[attempt]);
  }
}

if (require.main === module) {
  require('dotenv').config({ quiet: true });
  const cwd = path.resolve(__dirname, '..');
  migrate(process.env, (env) =>
    spawnSync(
      process.execPath,
      [
        require.resolve('prisma/build/index.js'),
        'migrate',
        'deploy',
        '--schema=prisma/schema.prisma',
      ],
      { cwd, env, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 },
    ),
  ).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { migrate, sessionCapacityFailure };
