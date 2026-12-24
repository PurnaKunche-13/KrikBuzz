import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MatchController } from './live';
test('HTTP headline uses only the Redis snapshot, with account-independent cache', async (t) => {
  const old = process.env.CRICKET_DATA_MODE;
  process.env.CRICKET_DATA_MODE = 'real';
  t.after(() => {
    if (old === undefined) delete process.env.CRICKET_DATA_MODE;
    else process.env.CRICKET_DATA_MODE = old;
  });
  let reads = 0;
  const packet = {
    matchId: 'sm-42',
    receivedAt: Date.now(),
    match: { id: 'sm-42' },
  } as any;
  const c = new MatchController(
    {} as any,
    {} as any,
    {
      latest: async (id: string) => {
        reads++;
        assert.equal(id, 'sm-42');
        return packet;
      },
    } as any,
  );
  const [a, b] = await Promise.all([c.headline('sm-42'), c.headline('sm-42')]);
  assert.deepEqual(a, { snapshot: packet });
  assert.deepEqual(b, a);
  assert.equal(reads, 1);
  assert.deepEqual(await c.headline('unknown'), { snapshot: null });
});
