// Exercise the production-built Nest routes with isolated DB and identity doubles.
require('reflect-metadata');
const assert = require('node:assert/strict');
const { Module, UnauthorizedException } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { Db } = require('../apps/api/dist/db');
const { AuthGuard, AuthService } = require('../apps/api/dist/auth');
const { PredictionController, RewardsController } = require('../apps/api/dist/fans');
const make = (id, userId, points, status = 'INCORRECT', matchId = 'sm-1') => ({
  id,
  userId,
  matchId,
  innings: 1,
  anchorCount: 4,
  anchorKey: 'a'.repeat(64),
  outcome: 'SIX',
  actual: status === 'CORRECT' ? 'SIX' : 'FOUR',
  points,
  status,
  createdAt: new Date(1700000000000),
  settledAt: new Date(1700000000000),
});
const rows = [
  make('a', 'one', -3),
  make('b', 'one', 40, 'CORRECT'),
  make('c', 'one', -3),
  make('d', 'two', 30, 'CORRECT'),
  make('e', 'one', null, 'PENDING', 'sm-2'),
];
rows[4].settledAt = null;
rows[4].actual = null;
const debits = [],
  orders = [];
const reward = { id: 'official', active: true, stock: 2, cost: 20 };
const fakeDb = {
  $queryRaw: async () => [],
  reward: {
    findUnique: async () => reward,
    update: async () => {
      reward.stock--;
    },
  },
  redemption: {
    findUnique: async ({ where }) =>
      orders.find(
        (x) =>
          x.userId === where.userId_requestId.userId &&
          x.requestId === where.userId_requestId.requestId,
      ),
    create: async ({ data }) => {
      const order = { ...data, id: 'order-' + orders.length };
      orders.push(order);
      return order;
    },
  },
  ledger: {
    findMany: async ({ where }) =>
      debits.filter((d) => d.userId === where.userId && d.kind === where.kind),
    create: async ({ data }) => {
      debits.push({ ...data, id: 'debit-' + debits.length });
    },
  },
  match: {
    findMany: async () => [
      { id: 'sm-1', teamA: 'A', teamB: 'B' },
      { id: 'sm-2', teamA: 'C', teamB: 'D' },
    ],
    findUnique: async () => null,
  },
  practiceCursor: { findUnique: async () => null },
  practicePrediction: {
    count: async ({ where }) => rows.filter((r) => r.userId === where.userId).length,
    findMany: async ({ where, select, skip = 0, take }) => {
      const found = rows.filter(
        (r) =>
          r.userId === where.userId &&
          (!where.matchId || r.matchId === where.matchId) &&
          (!where.settledAt || r.settledAt !== null) &&
          (!where.points || r.points !== null),
      );
      return (select ? found : found.slice().reverse()).slice(
        skip,
        take === undefined ? undefined : skip + take,
      );
    },
  },
};
fakeDb.$transaction = async (fn) => fn(fakeDb);
const fakeAuth = {
  authenticate: async (auth) => {
    if (!['Bearer one', 'Bearer two'].includes(auth)) throw new UnauthorizedException();
    return { id: auth.slice(7), role: 'FAN' };
  },
};
class TestModule {}
Module({
  controllers: [PredictionController, RewardsController],
  providers: [
    { provide: Db, useValue: fakeDb },
    { provide: AuthService, useValue: fakeAuth },
    AuthGuard,
  ],
})(TestModule);
(async () => {
  const app = await NestFactory.create(TestModule, { logger: false });
  try {
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const get = (path, token) =>
      fetch(origin + '/api/predictions/' + path, {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      });
    assert.equal((await get('practice-summary')).status, 401);
    const r = await get('practice-summary?page=1', 'one');
    assert.equal(r.status, 200, await r.clone().text());
    const history = await r.json();
    assert.equal(history.wallet.available, 37);
    assert.equal(history.wallet.deducted, 3);
    assert.equal(history.count, 4);
    assert.ok(history.rows.every((p) => p.userId === 'one'));
    assert.equal(history.rows.find((p) => p.id === 'a').appliedPoints, 0);
    assert.equal(history.rows.find((p) => p.id === 'c').appliedPoints, -3);
    assert.equal(history.rows.find((p) => p.id === 'e').appliedPoints, null);
    const other = await (await get('practice-summary', 'two')).json();
    assert.equal(other.wallet.available, 30);
    assert.equal(other.count, 1);
    const card = await (await get('practice/sm-1', 'one')).json();
    assert.equal(card.points, history.wallet.available);
    assert.equal(card.rows.length, 3);
    assert.equal((await get('practice-summary?page=0', 'one')).status, 400);
    const key = 'd93bcde8-5c3c-46d6-9bd1-2ef4026dd356';
    const redeem = (requestId, token = 'one') =>
      fetch(origin + '/api/rewards/redeem', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ rewardId: 'official', requestId }),
      });
    const rr = await redeem(key);
    assert.equal(rr.status, 201, await rr.clone().text());
    assert.equal((await rr.json()).wallet.available, 17);
    assert.equal((await (await get('wallet', 'one')).json()).available, 17);
    assert.equal(
      (await (await get('practice-summary', 'one')).json()).wallet.redeemed,
      20,
    );
    assert.equal((await redeem(key)).status, 201);
    assert.equal(orders.length, 1);
    assert.equal(debits.length, 1);
    assert.equal(reward.stock, 1);
    assert.equal((await redeem('a93bcde8-5c3c-46d6-9bd1-2ef4026dd356')).status, 400);
    assert.equal((await (await get('wallet', 'two')).json()).available, 30);
    console.log(
      'Authenticated practice history, per-account wallet, zero floor and card balance HTTP routes passed.',
    );
  } finally {
    await app.close();
  }
})().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
