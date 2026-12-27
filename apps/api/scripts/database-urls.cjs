// Shared connection policy for Prisma runtime queries and the migration CLI.
function parseDatabaseUrl(value, label) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch {
    throw new Error(label + ' must be a valid PostgreSQL connection URL');
  }
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    !url.pathname ||
    url.pathname === '/'
  ) {
    throw new Error(label + ' must be a valid PostgreSQL connection URL');
  }
  return url;
}

function sharedSupabase(url) {
  return url.hostname.endsWith('.pooler.supabase.com');
}

function supabase(url) {
  return sharedSupabase(url) || url.hostname.endsWith('.supabase.co');
}

function limitPool(url, limit, capExisting) {
  const previous = Number(url.searchParams.get('connection_limit'));
  const valid = Number.isSafeInteger(previous) && previous > 0;
  url.searchParams.set(
    'connection_limit',
    String(valid ? (capExisting ? Math.min(previous, limit) : previous) : limit),
  );
  if (!url.searchParams.has('pool_timeout')) url.searchParams.set('pool_timeout', '10');
  if (supabase(url) && !url.searchParams.has('sslmode')) {
    url.searchParams.set('sslmode', 'require');
  }
  return url;
}

function runtimeDatabaseUrl(value) {
  const url = parseDatabaseUrl(value, 'DATABASE_URL');
  if (sharedSupabase(url)) {
    if (!url.port || url.port === '5432' || url.port === '6543') {
      url.port = '6543';
      url.searchParams.set('pgbouncer', 'true');
    } else {
      throw new Error('Use Supabase shared pooler port 5432 or 6543');
    }
  }
  return limitPool(url, 3, supabase(url)).toString();
}

function migrationDatabaseUrl(env) {
  const source = parseDatabaseUrl(env.DATABASE_URL, 'DATABASE_URL');
  const explicit = Boolean(env.DIRECT_URL?.trim());
  const url = explicit
    ? parseDatabaseUrl(env.DIRECT_URL, 'DIRECT_URL')
    : new URL(source);
  if (sharedSupabase(url)) {
    if (explicit && url.port === '6543') {
      throw new Error('DIRECT_URL must use Supabase session port 5432 or direct access');
    }
    if (url.port && !['5432', '6543'].includes(url.port)) {
      throw new Error('Invalid Supabase migration pooler port');
    }
    url.port = '5432';
    url.searchParams.delete('pgbouncer');
  } else if (url.searchParams.get('pgbouncer') === 'true') {
    throw new Error('Configure DIRECT_URL with a non-transaction migration connection');
  }
  if (
    source.pathname !== url.pathname ||
    (source.searchParams.get('schema') || 'public') !==
      (url.searchParams.get('schema') || 'public')
  ) {
    throw new Error('DATABASE_URL and DIRECT_URL must use the same database and schema');
  }
  // A migration process needs session continuity, not a large runtime pool.
  url.searchParams.set('connection_limit', '1');
  if (!url.searchParams.has('pool_timeout')) url.searchParams.set('pool_timeout', '10');
  if (supabase(url) && !url.searchParams.has('sslmode')) {
    url.searchParams.set('sslmode', 'require');
  }
  return url.toString();
}

module.exports = { runtimeDatabaseUrl, migrationDatabaseUrl };
