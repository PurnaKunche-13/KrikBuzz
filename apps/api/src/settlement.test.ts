import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settleDelivery } from './settlement';
import type { Prisma } from '@prisma/client';
test('settlement credits correct predictions, deducts wrong picks, ignores other deliveries and replay', async () => {
  const rows = [
    {
      id: 'a',
      userId: 'u',
      matchId: 'm',
      sequence: 3,
      outcome: 'FOUR',
      points: null as number | null,
      actual: '',
    },
    {
      id: 'b',
      userId: 'v',
      matchId: 'm',
      sequence: 3,
      outcome: 'SIX',
      points: null as number | null,
      actual: '',
    },
    {
      id: 'c',
      userId: 'u',
      matchId: 'm',
      sequence: 4,
      outcome: 'FOUR',
      points: null as number | null,
      actual: '',
    },
  ];
  const ledger = new Map<string, number>();
  const balances: Record<string, number> = { u: 1250, v: 100 };
  const tx = {
    $queryRaw: async () => [],
    prediction: {
      findMany: async ({ where }: any) =>
        rows.filter(
          (r) =>
            r.matchId === where.matchId &&
            r.sequence === where.sequence &&
            r.points === null,
        ),
      updateMany: async ({ where, data }: any) => {
        const r = rows.find((r) => r.id === where.id && r.points === null);
        if (!r) return { count: 0 };
        Object.assign(r, data);
        return { count: 1 };
      },
    },
    ledger: {
      create: async ({ data }: any) => {
        assert(!ledger.has(data.reference));
        ledger.set(data.reference, data.delta);
      },
    },
    user: {
      findUniqueOrThrow: async ({ where }: any) => ({ points: balances[where.id] }),
      update: async ({ where, data }: any) => {
        balances[where.id] += data.points.increment;
      },
    },
  } as unknown as Prisma.TransactionClient;
  assert.equal(await settleDelivery(tx, 'm', 3, 'UNKNOWN'), 0);
  assert.equal(await settleDelivery(tx, 'm', 3, 'FOUR'), 2);
  assert.equal(await settleDelivery(tx, 'm', 3, 'FOUR'), 0);
  assert.deepEqual(balances, { u: 1280, v: 97 });
  assert.equal(ledger.size, 2);
  assert.equal(rows[2].points, null);
});
test('incorrect settlement clips to zero and later correct picks do not pay old debt', async () => {
  const rows = [
    {
      id: 'a',
      userId: 'u',
      matchId: 'm',
      sequence: 1,
      outcome: 'SIX',
      points: null as number | null,
      actual: '',
    },
    {
      id: 'b',
      userId: 'u',
      matchId: 'm',
      sequence: 2,
      outcome: 'SIX',
      points: null as number | null,
      actual: '',
    },
    {
      id: 'c',
      userId: 'u',
      matchId: 'm',
      sequence: 3,
      outcome: 'FOUR',
      points: null as number | null,
      actual: '',
    },
  ];
  let balance = 2;
  const deltas: number[] = [];
  const tx = {
    $queryRaw: async () => [],
    prediction: {
      findMany: async ({ where }: any) =>
        rows.filter((r) => r.sequence === where.sequence && r.points === null),
      updateMany: async ({ where, data }: any) => {
        const r = rows.find((r) => r.id === where.id && r.points === null);
        if (!r) return { count: 0 };
        Object.assign(r, data);
        return { count: 1 };
      },
    },
    ledger: {
      create: async ({ data }: any) => {
        deltas.push(data.delta);
      },
    },
    user: {
      findUniqueOrThrow: async () => ({ points: balance }),
      update: async ({ data }: any) => {
        balance += data.points.increment;
      },
    },
  } as unknown as Prisma.TransactionClient;
  await settleDelivery(tx, 'm', 1, 'FOUR');
  assert.equal(balance, 0);
  await settleDelivery(tx, 'm', 2, 'FOUR');
  assert.equal(balance, 0);
  await settleDelivery(tx, 'm', 3, 'FOUR');
  assert.equal(balance, 30);
  assert.deepEqual(deltas, [-2, 0, 30]);
});
