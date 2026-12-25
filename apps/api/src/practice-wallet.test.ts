import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computePracticeWallet,
  decoratePractice,
  readPracticeWallet,
} from './practice-wallet';
import { clampedDelta } from './points';
const p = (
  id: string,
  points: number | null,
  status = points === null ? 'PENDING' : points > 0 ? 'CORRECT' : 'INCORRECT',
) => ({ id, status, points });
test('penalty is capped by available points and does not create future debt', () => {
  const rows = [
    p('a', -3),
    p('b', 10),
    p('c', -3),
    p('d', -3),
    p('e', -3),
    p('f', -3),
    p('g', -3),
    p('h', 30),
    p('i', null),
    p('j', 0, 'VOID'),
  ];
  const { wallet, applied } = computePracticeWallet(rows);
  assert.deepEqual(
    [...applied.values()].map((x) => x.appliedPoints),
    [0, 10, -3, -3, -3, -1, 0, 30, 0],
  );
  assert.equal(wallet.available, 30);
  assert.equal(wallet.earned, 40);
  assert.equal(wallet.deducted, 10);
  assert.equal(wallet.correct, 2);
  assert.equal(wallet.incorrect, 6);
  assert.equal(wallet.voided, 1);
  assert.ok([...applied.values()].every((x) => x.balanceAfter! >= 0));
  assert.equal(decoratePractice(rows[8], applied).appliedPoints, null);
});
test('zero and partial balances, negative penalty and credit', () => {
  for (const [balance, nominal, delta] of [
    [0, -3, 0],
    [1, -3, -1],
    [2, -3, -2],
    [3, -3, -3],
    [10, -3, -3],
    [0, 30, 30],
  ])
    assert.equal(clampedDelta(balance, nominal), delta);
});
test('correction replaces one result rather than double-crediting and recomputes later floors', () => {
  const first = [p('a', 30), p('b', -3), p('c', 10)];
  assert.equal(computePracticeWallet(first).wallet.available, 37);
  const corrected = [p('a', -3), ...first.slice(1)];
  const { wallet, applied } = computePracticeWallet(corrected);
  assert.equal(wallet.available, 10);
  assert.equal(applied.get('a')?.appliedPoints, 0);
  assert.equal(applied.get('b')?.appliedPoints, 0);
  // Legacy zero-charge wrong results stay zero.
  assert.equal(computePracticeWallet([p('a', 10), p('old', 0)]).wallet.available, 10);
});
test('wallet query is account-scoped and ordered by stable first settlement', async () => {
  const db: any = {
    ledger: {
      findMany: async (args: any) => {
        assert.deepEqual(args.where.kind.in, [
          'PRACTICE_REDEMPTION',
          'PRACTICE_CLUB_CREATION',
          'PRACTICE_DREAM_AWARD',
        ]);
        assert.equal(args.where.userId, 'u');
        return [];
      },
    },
    practicePrediction: {
      findMany: async (args: any) => {
        assert.equal(args.where.userId, 'u');
        assert.deepEqual(args.orderBy, [
          { settledAt: 'asc' },
          { createdAt: 'asc' },
          { id: 'asc' },
        ]);
        return [p('a', 30), p('b', -3)];
      },
    },
  };
  assert.equal((await readPracticeWallet(db, 'u')).wallet.available, 27);
});

test('redemption is replayed before subsequent wrong predictions', () => {
  const rows = [
    { ...p('first', 10), settledAt: new Date(100) },
    { ...p('wrong', -3), settledAt: new Date(300) },
    { ...p('later', 20), settledAt: new Date(400) },
  ];
  const debits = [{ id: 'spend', delta: -9, createdAt: new Date(200) }];
  const { wallet, applied } = computePracticeWallet(rows, debits);
  assert.equal(wallet.available, 20);
  assert.equal(wallet.redeemed, 9);
  assert.equal(wallet.deducted, 1);
  assert.equal(applied.get('wrong')?.appliedPoints, -1);
  const corrected = computePracticeWallet(
    [{ ...rows[0], points: -3, status: 'INCORRECT' }, ...rows.slice(1)],
    debits,
  );
  assert.equal(corrected.wallet.available, 11);
  assert.equal(corrected.wallet.redeemed, 9);
  assert.equal(corrected.wallet.deducted, 0);
  assert.equal(corrected.wallet.correctionOffset, 0);
  assert.equal(computePracticeWallet([rows[1]], debits).wallet.correctionOffset, 9);
});

test('published Dream XI awards are redeemable practice points and respect wallet chronology', () => {
  const rows = [{ ...p('wrong', -3), settledAt: new Date(300) }];
  const ledger = [
    { id: 'dream', delta: 20, kind: 'PRACTICE_DREAM_AWARD', createdAt: new Date(100) },
    { id: 'spend', delta: -19, kind: 'PRACTICE_REDEMPTION', createdAt: new Date(200) },
  ];
  const { wallet, applied } = computePracticeWallet(rows, ledger);
  assert.equal(wallet.available, 0);
  assert.equal(wallet.earned, 20);
  assert.equal(wallet.redeemed, 19);
  assert.equal(applied.get('wrong')?.appliedPoints, -1);
});
