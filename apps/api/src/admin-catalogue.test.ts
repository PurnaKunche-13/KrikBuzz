import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AdminController, rewardSchema } from './fans';
const product = {
  name: 'Example jersey',
  description: 'Synthetic test product',
  category: 'Jerseys',
  imageUrl: 'https://example.test/photo.png',
  cost: 250,
  stock: 4,
  active: true,
};
const req = {
  user: {
    id: 'admin',
    name: 'Admin',
    email: 'admin@example.test',
    role: 'ADMIN',
    points: 0,
  },
  headers: {},
} as const;
test('product validation requires positive integer points and nonnegative integer stock', () => {
  assert.equal(rewardSchema.safeParse(product).success, true);
  for (const invalid of [
    { ...product, cost: 0 },
    { ...product, cost: 2.5 },
    { ...product, stock: -1 },
    { ...product, imageUrl: 'javascript:alert(1)' },
  ])
    assert.equal(rewardSchema.safeParse(invalid).success, false);
});
test('stale catalogue edits fail rather than overwriting inventory', async () => {
  let updates = 0,
    audits = 0;
  const tx = {
    reward: {
      updateMany: async () => {
        updates++;
        return { count: 0 };
      },
      findUnique: async () => ({ id: 'item' }),
    },
    audit: {
      create: async () => {
        audits++;
      },
    },
  };
  const c = new AdminController({ $transaction: async (fn: any) => fn(tx) } as any);
  await assert.rejects(
    c.update('item', req as any, { ...product, version: 1 }),
    /Inventory changed/,
  );
  assert.equal(updates, 1);
  assert.equal(audits, 0);
});
test('successful catalogue edit changes version and audits action', async () => {
  let condition: any;
  let audit: any;
  const tx = {
    reward: {
      updateMany: async (p: any) => {
        condition = p;
        return { count: 1 };
      },
      findUniqueOrThrow: async () => ({ ...product, id: 'item', version: 2 }),
    },
    audit: {
      create: async (d: any) => {
        audit = d;
      },
    },
  };
  const c = new AdminController({ $transaction: async (fn: any) => fn(tx) } as any);
  assert.equal(
    (await c.update('item', req as any, { ...product, version: 1 })).version,
    2,
  );
  assert.deepEqual(condition.where, { id: 'item', version: 1 });
  assert.deepEqual(condition.data.version, { increment: 1 });
  assert.equal(audit.data.action, 'UPDATE_REWARD');
});
test('internal reward image references accept only immutable WebP paths, and unknown files cannot be attached', async () => {
  const path = '/reward-images/' + 'a'.repeat(64) + '.webp';
  assert.equal(rewardSchema.safeParse({ ...product, imageUrl: path }).success, true);
  for (const imageUrl of [
    '/reward-images/evil.webp',
    '/api/admin/audit',
    '//evil.test/a.webp',
    'data:image/svg+xml,test',
  ])
    assert.equal(rewardSchema.safeParse({ ...product, imageUrl }).success, false);
  const tx = {
    rewardImage: { findUnique: async () => null },
    reward: {
      create: async () => {
        throw Error('must not create');
      },
    },
  };
  const c = new AdminController({ $transaction: async (fn: any) => fn(tx) } as any);
  await assert.rejects(
    c.create(req as any, { ...product, imageUrl: path }),
    /Uploaded photo not found/,
  );
});
test('voiding a credited prediction cannot overdraw the wallet or deduct twice', async () => {
  const prediction = {
    id: 'pred',
    matchId: 'm',
    userId: 'u',
    points: 30,
    actual: 'FOUR',
  };
  let points = 2;
  const ledger: number[] = [];
  const tx = {
    $queryRaw: async () => [],
    prediction: {
      findUnique: async () => prediction,
      findUniqueOrThrow: async () => prediction,
      update: async ({ data }: any) => {
        Object.assign(prediction, data);
      },
    },
    user: {
      findUniqueOrThrow: async () => ({ points }),
      update: async ({ data }: any) => {
        points += data.points.increment;
      },
    },
    ledger: {
      create: async ({ data }: any) => {
        ledger.push(data.delta);
      },
    },
    audit: { create: async () => ({}) },
  };
  const c = new AdminController({ $transaction: async (fn: any) => fn(tx) } as any);
  await c.voidPrediction('ball', 'pred', req as any);
  assert.equal(points, 0);
  assert.deepEqual(ledger, [-2]);
  assert.equal(prediction.actual, 'VOID');
  await c.voidPrediction('ball', 'pred', req as any);
  assert.equal(points, 0);
  assert.deepEqual(ledger, [-2]);
});
