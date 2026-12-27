import test from 'node:test';
import assert from 'node:assert/strict';
import { PublicReads, checkConfig } from './runtime';
import { SportmonksService } from './sportmonks';
import { LiveGateway } from './live';
test('simultaneous public reads share work and failures are evicted', async () => {
  const cache = new PublicReads();
  let calls = 0;
  const read = () => cache.read('match', 500, async () => ++calls);
  assert.deepEqual(
    await Promise.all(Array.from({ length: 1000 }, read)),
    Array(1000).fill(1),
  );
  await assert.rejects(
    cache.read('retry', 500, async () => {
      throw Error('down');
    }),
  );
  assert.equal(await cache.read('retry', 500, async () => 2), 2);
});
test('split roles fail closed on incomplete config', () => {
  const common = {
    CRICKET_DATA_MODE: 'real',
    DATABASE_URL: 'postgresql://host/db',
    REDIS_URL: 'redis://host',
  };
  checkConfig({});
  assert.throws(() => checkConfig({ RENDER: 'true' }));
  assert.throws(() => checkConfig({ ...common, KB_ROLE: 'worker', REDIS_URL: '' }));
  // Worker still serves the simulator without a real-provider token.
  checkConfig({ ...common, KB_ROLE: 'worker' });
  checkConfig({ ...common, KB_ROLE: 'worker', SPORTMONKS_API_TOKEN: 'test' });
  const api = {
    ...common,
    KB_ROLE: 'api',
    SUPABASE_URL: 'https://test.invalid',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    ADMIN_EMAILS: 'admin@test.invalid',
  };
  assert.throws(() => checkConfig({ ...api, WEB_ORIGINS: '*' }));
  checkConfig({ ...api, WEB_ORIGINS: 'https://test.invalid' });
});
test('API shares worker status and queues one card per fixture', async () => {
  const prior = process.env.KB_ROLE;
  process.env.KB_ROLE = 'api';
  try {
    const requests: string[] = [];
    const svc = new SportmonksService(
      null as any,
      {
        readStatus: async () => ({ health: 'connected' }),
        requestCard: async (id: string) => requests.push(id),
      } as any,
    );
    svc.onModuleInit();
    for (let i = 0; i < 10; i++) svc.requestDetail('sm-10');
    assert.deepEqual(requests, ['sm-10']);
    assert.equal((await svc.sharedStatus()).health, 'connected');
    await svc.onModuleDestroy();
  } finally {
    if (prior === undefined) delete process.env.KB_ROLE;
    else process.env.KB_ROLE = prior;
  }
});
test('rejoining an existing fixture leaves stale rooms and fetches latest after join', async () => {
  const rooms = new Set(['match:old', 'chat:1']);
  const sock = {
    rooms,
    data: {},
    leave: (s: string) => rooms.delete(s),
    join: (s: string) => rooms.add(s),
  };
  const gw = new LiveGateway(
    null as any,
    null as any,
    { latest: async () => ({ fresh: rooms.has('match:sm-1') }) } as any,
  );
  assert.deepEqual(await gw.watch(sock as any, { matchId: 'sm-1' }), {
    ok: true,
    snapshot: { fresh: true },
  });
  assert.deepEqual([...rooms], ['chat:1', 'match:sm-1']);
});
test('combined trial runs both the web API and cricket feed with complete settings', () => {
  const env = {
    RENDER: 'true',
    KB_ROLE: 'combined',
    CRICKET_DATA_MODE: 'real',
    DATABASE_URL: 'postgresql://test/db',
    REDIS_URL: 'redis://test',
    SUPABASE_URL: 'https://test.invalid',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    WEB_ORIGINS: 'https://krikbuzz-1n1v.onrender.com',
    ADMIN_EMAILS: 'admin@test.invalid',
    SPORTMONKS_API_TOKEN: 'test',
  };
  checkConfig(env);
  checkConfig({ ...env, SPORTMONKS_API_TOKEN: '' });
  for (const key of [
    'WEB_ORIGINS',
    'ADMIN_EMAILS',
    'REDIS_URL',
    'DATABASE_URL',
    'SUPABASE_URL',
    'SUPABASE_PUBLISHABLE_KEY',
  ])
    assert.throws(() => checkConfig({ ...env, [key]: '' }));
});

test('real API permits a dedicated local administrator without a Google admin allowlist', () => {
  const env = {
    RENDER: 'true',
    KB_ROLE: 'combined',
    CRICKET_DATA_MODE: 'real',
    DATABASE_URL: 'postgresql://test/db',
    REDIS_URL: 'redis://test',
    SUPABASE_URL: 'https://test.invalid',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    WEB_ORIGINS: 'https://test.invalid',
    AUTH_ADMIN_EMAIL: 'owner@example.test',
    AUTH_ADMIN_PASSWORD: 'test-password-1234',
    AUTH_JWT_SECRET: 'local-admin-test-secret-with-at-least-32-characters',
  };
  checkConfig(env);
  assert.throws(() => checkConfig({ ...env, AUTH_ADMIN_PASSWORD: '' }), /Configure both/);
  assert.throws(() => checkConfig({ ...env, AUTH_JWT_SECRET: '' }), /AUTH_JWT_SECRET/);
});
