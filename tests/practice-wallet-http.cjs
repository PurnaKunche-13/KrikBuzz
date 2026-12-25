// Exercise the production-built Nest routes with isolated DB and identity doubles.
require('reflect-metadata');
const assert = require('node:assert/strict');
const { Module, UnauthorizedException } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { Db } = require('../apps/api/dist/db');
const { AuthGuard, AuthService } = require('../apps/api/dist/auth');
const {
  PredictionController,
  RewardsController,
  AdminController,
} = require('../apps/api/dist/fans');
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
const reward = { id: 'official', name: 'Cricket cap', active: true, stock: 2, cost: 20 };
const audit = [];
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
      where.id
        ? orders.find((x) => x.id === where.id)
        : orders.find(
            (x) =>
              x.userId === where.userId_requestId.userId &&
              x.requestId === where.userId_requestId.requestId,
          ),
    findMany: async ({ where }) => orders.filter((x) => x.userId === where.userId),
    create: async ({ data }) => {
      const order = {
        ...data,
        id: 'order-' + orders.length,
        reward: { ...reward },
        version: 0,
      };
      orders.push(order);
      return order;
    },
    update: async ({ where, data }) => {
      const order = orders.find((x) => x.id === where.id);
      Object.assign(order, data, { version: order.version + data.version.increment });
      return order;
    },
  },
  audit: { create: async ({ data }) => audit.push(data) },
  ledger: {
    findMany: async ({ where }) =>
      debits.filter((d) => d.userId === where.userId && where.kind.in.includes(d.kind)),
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
    if (!['Bearer one', 'Bearer two', 'Bearer admin'].includes(auth))
      throw new UnauthorizedException();
    return { id: auth.slice(7), role: auth === 'Bearer admin' ? 'ADMIN' : 'FAN' };
  },
};
class TestModule {}
Module({
  controllers: [PredictionController, RewardsController, AdminController],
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
    const delivery = {
      recipientName: 'Example Fan',
      mobile: '+91 90000 00000',
      addressLine1: '12 Example Street',
      city: 'Example City',
      state: 'Andhra Pradesh',
      postalCode: '534001',
      country: 'India',
    };
    const redeem = (requestId, token = 'one', changes = {}) =>
      fetch(origin + '/api/rewards/redeem', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rewardId: 'official',
          requestId,
          expectedCost: 20,
          delivery,
          ...changes,
        }),
      });
    assert.equal((await redeem(key, 'one', { delivery: undefined })).status, 400);
    assert.equal((await redeem(key, 'one', { expectedCost: 21 })).status, 409);
    assert.equal(debits.length, 0);
    assert.equal(reward.stock, 2);
    const rr = await redeem(key);
    assert.equal(rr.status, 201, await rr.clone().text());
    const order = await rr.json();
    assert.equal(order.status, 'ORDER_PLACED');
    assert.equal(order.wallet.available, 17);
    assert.equal(order.cost, 20);
    assert.equal(order.delivery.mobile, delivery.mobile);
    const { estimatedDeliveryDate } = require('../apps/api/dist/delivery');
    assert.equal(
      order.estimatedDeliveryDate,
      estimatedDeliveryDate(new Date(order.createdAt)).toISOString(),
    );
    assert.equal((await (await get('wallet', 'one')).json()).available, 17);
    assert.equal(
      (await (await get('practice-summary', 'one')).json()).wallet.redeemed,
      20,
    );
    const sameOrder = await (await redeem(key)).json();
    assert.equal(sameOrder.id, order.id);
    assert.equal(sameOrder.wallet.available, 17);
    assert.equal(orders.length, 1);
    assert.equal(debits.length, 1);
    assert.equal(reward.stock, 1);
    assert.equal((await redeem('a93bcde8-5c3c-46d6-9bd1-2ef4026dd356')).status, 400);
    assert.equal((await (await get('wallet', 'two')).json()).available, 30);
    const listOrders = (token) =>
      fetch(origin + '/api/rewards/orders', {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      });
    assert.equal((await listOrders()).status, 401);
    assert.deepEqual(await (await listOrders('two')).json(), []);
    assert.equal(
      (await (await listOrders('one')).json())[0].delivery.recipientName,
      delivery.recipientName,
    );
    const update = (
      status,
      version,
      token = 'admin',
      courier = 'Self delivery',
      trackingNumber = 'TEST-123',
    ) =>
      fetch(origin + '/api/admin/orders/' + order.id, {
        method: 'PUT',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          version,
          courier,
          trackingNumber,
          shipmentNote: 'Order progress update',
        }),
      });
    assert.equal((await update('DELIVERY_INITIATED', 0, 'one')).status, 403);
    assert.equal((await update('DELIVERED', 0)).status, 409);
    const initiated = await update('DELIVERY_INITIATED', 0);
    assert.equal(initiated.status, 200, await initiated.clone().text());
    assert.ok((await initiated.json()).deliveryInitiatedAt);
    assert.equal((await update('SHIPPED', 0)).status, 409);
    assert.equal((await update('SHIPPED', 1, 'admin', '')).status, 400);
    const shipment = await update('SHIPPED', 1);
    assert.equal(shipment.status, 200, await shipment.clone().text());
    const shipped = await shipment.json();
    assert.equal(shipped.trackingNumber, 'TEST-123');
    assert.ok(shipped.shippedAt);
    assert.equal((await update('OUT_FOR_DELIVERY', 2)).status, 200);
    assert.equal((await update('DELIVERED', 3)).status, 200);
    const delivered = (await (await listOrders('one')).json())[0];
    assert.equal(delivered.status, 'DELIVERED');
    assert.ok(delivered.deliveredAt);
    assert.equal(delivered.estimatedDeliveryDate, order.estimatedDeliveryDate);
    assert.equal(audit.length, 4);
    assert.equal(debits.length, 1);
    assert.equal((await (await get('wallet', 'one')).json()).available, 17);
    console.log(
      'Authenticated wallet, checkout validation, exact delivery estimate, idempotent debit, private order list, administrator shipment stages and delivery tracking passed.',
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
