import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PredictionController } from './fans';
import { updatePractice } from './practice';
import { prefixKey, type ObservedDelivery } from './practice-rules';
import type { Score } from '@krikbuzz/contracts';
const row = (
  id: string,
  outcome: ObservedDelivery['outcome'] = 'DOT',
  legal = true,
): ObservedDelivery => ({ id, outcome, legal });
test('real-match practice confirmation, duplicate lock, settlement, replay and correction using transaction doubles', async (t) => {
  const priorMode = process.env.CRICKET_DATA_MODE;
  process.env.CRICKET_DATA_MODE = 'real';
  t.after(() => {
    if (priorMode === undefined) delete process.env.CRICKET_DATA_MODE;
    else process.env.CRICKET_DATA_MODE = priorMode;
  });
  const initial = [row('1'), row('2'), row('3')],
    key = prefixKey(initial.map((r) => r.id));
  let cursor: any = {
    matchId: 'sm-1',
    innings: 1,
    key,
    deliveries: initial,
    legalBalls: 3,
    runs: 0,
    wickets: 0,
    updatedAt: new Date(),
  };
  const score = {
    status: 'LIVE',
    providerStatus: '1st Innings',
    innings: 1,
    legalBalls: 3,
    runs: 0,
    wickets: 0,
    scoreAvailable: true,
  } as Score;
  const match = { source: 'sportmonks', paused: false, completedAt: null, score };
  const picks: any[] = [];
  const fields = [
    'anchorKey',
    'anchorCount',
    'outcome',
    'status',
    'actual',
    'targetBallId',
    'points',
  ];
  const fits = (p: any, where: any): boolean =>
    Object.entries(where).every(([k, v]: [string, any]) => {
      if (k === 'OR') return v.some((x: any) => fits(p, x));
      if (v !== null && typeof v === 'object')
        return 'in' in v
          ? v.in.includes(p[k])
          : 'not' in v
            ? p[k] !== v.not
            : 'lt' in v
              ? p[k] < v.lt
              : true;
      return p[k] === v;
    });
  const db: any = {
    $queryRaw: async () => [],
    ledger: { findMany: async () => [] },
    match: {
      findUnique: async () => match,
      findMany: async () => [{ id: 'sm-1', teamA: 'Team A', teamB: 'Team B' }],
    },
    practiceCursor: {
      findUnique: async () => cursor,
      upsert: async ({ update }: any) => {
        cursor = { ...cursor, ...update };
      },
    },
    practicePrediction: {
      findUnique: async ({ where }: any) =>
        picks.find((p) => fits(p, where.userId_matchId_innings_anchorCount)),
      create: async ({ data }: any) => {
        const p = {
          id: 'p' + picks.length,
          status: 'PENDING',
          points: null,
          actual: null,
          targetBallId: null,
          settledAt: null,
          createdAt: new Date(),
          ...data,
        };
        picks.push(p);
        return p;
      },
      count: async ({ where }: any) => picks.filter((p) => fits(p, where)).length,
      findMany: async ({ where, skip = 0, take }: any) =>
        picks
          .filter((p) => fits(p, where))
          .slice(skip, take === undefined ? undefined : skip + take),
      groupBy: async ({ where }: any) =>
        Array.from(
          new Map<string, any>(
            picks
              .filter((p) => fits(p, where))
              .map((p) => [
                JSON.stringify(fields.map((k) => p[k])),
                Object.fromEntries(fields.map((k) => [k, p[k]])),
              ]),
          ).values(),
        ),
      updateMany: async ({ where, data }: any) => {
        const rows = picks.filter((p) => fits(p, where));
        for (const r of rows) Object.assign(r, data);
        return { count: rows.length };
      },
    },
  };
  db.$transaction = async (fn: any) => fn(db);
  const c = new PredictionController(db),
    req = { user: { id: 'u' } } as any;
  const body = { key, innings: 1, count: 3, outcome: 'FOUR' };
  assert.equal((await c.practiceState(req, 'sm-1')).open, true);
  const p = await c.practicePick(req, 'sm-1', body);
  assert.equal((await c.practicePick(req, 'sm-1', body)).id, p.id);
  await assert.rejects(
    c.practicePick(req, 'sm-1', { ...body, outcome: 'SIX' }),
    /locked/,
  );
  const req2 = { user: { id: 'other' } } as any;
  await assert.rejects(
    c.practicePick(req2, 'sm-1', { ...body, key: 'a'.repeat(64) }),
    /changed/,
  );
  const next = [...initial, row('4', 'WIDE', false), row('5'), row('6', 'FOUR')];
  const sc = { ...score, legalBalls: 5, runs: 5 };
  await updatePractice(db, 'sm-1', sc, next, Date.now(), []);
  assert.equal(p.points, 30);
  assert.equal(p.status, 'CORRECT');
  const firstSettlement = p.settledAt;
  const history = await c.practiceSummary(req, '1');
  assert.equal(history.wallet.available, 30);
  assert.equal(history.rows[0].appliedPoints, 30);
  assert.equal(history.rows[0].balanceAfter, 30);
  assert.equal(history.rows[0].matchName, 'Team A vs Team B');
  assert.equal((await c.practiceSummary(req2, '1')).count, 0);
  await updatePractice(db, 'sm-1', sc, next, Date.now(), []);
  assert.equal(p.points, 30);
  await updatePractice(
    db,
    'sm-1',
    { ...sc, runs: 7 },
    [...next.slice(0, -1), row('6', 'SIX')],
    Date.now(),
    ['6'],
  );
  assert.equal(p.points, -3);
  assert.equal(p.status, 'INCORRECT');
  assert.equal(p.settledAt, firstSettlement);
  assert.equal((await c.practiceState(req, 'sm-1')).points, 0);
  const corrected = await c.practiceSummary(req, '1');
  assert.equal(corrected.wallet.available, 0);
  assert.equal(corrected.rows[0].appliedPoints, 0);
  assert.equal(corrected.rows[0].nominalPoints, -3);
  // Previously incorrect prediction is not charged twice or treated as debt.
  await updatePractice(
    db,
    'sm-1',
    { ...sc, runs: 7 },
    [...next.slice(0, -1), row('6', 'SIX')],
    Date.now(),
    ['6'],
  );
  assert.equal((await c.practiceSummary(req, '1')).wallet.available, 0);
  // No legacy wallet mutation or ledger write adapter exists; accidental crediting would throw.
});
