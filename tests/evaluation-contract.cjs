// Real Nest HTTP routes, AuthService, simulator, settlement and native WebSocket hub.
// Isolated in-memory DB transaction double and Redis publish double; no live credentials.
require('reflect-metadata');
const assert = require('node:assert/strict');
const { Module, Controller, Get } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { WebSocket } = require('ws');
const { randomUUID } = require('node:crypto');
const { Db } = require('../apps/api/dist/db');
const { AuthService, AuthController, AuthGuard } = require('../apps/api/dist/auth');
const { LiveService, MatchController } = require('../apps/api/dist/live');
const { MatchContractController } = require('../apps/api/dist/match-contract');
const { NativeHub } = require('../apps/api/dist/native-hub');
const { FastScoreService } = require('../apps/api/dist/fast-score');
const { SportmonksService } = require('../apps/api/dist/sportmonks');
const { initialScore } = require('../apps/api/dist/engine');
const { bucketPoints } = require('../apps/api/dist/contract-rules');
process.env.AUTH_JWT_SECRET = 'integration-only-' + randomUUID() + randomUUID();
process.env.AUTH_ADMIN_EMAIL = 'admin@example.test';
process.env.AUTH_ADMIN_PASSWORD = 'test-password-strong';
process.env.CRICKET_DATA_MODE = 'real';
delete process.env.AI_API_KEY;
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (String(url) === 'https://mock-ai.invalid/chat') {
    const body = JSON.parse(options.body);
    const user = body.messages[1].content;
    const result = body.messages[0].content.includes('Moderate fan chat')
      ? user.includes('disguised insult')
        ? 'BLOCK'
        : 'ALLOW'
      : 'unknown';
    return new Response(JSON.stringify({ choices: [{ message: { content: result } }] }), {
      status: 200,
    });
  }
  return originalFetch(url, options);
};
const m = {
  id: 'demo',
  source: 'demo',
  name: 'Demo',
  teamA: 'A',
  teamB: 'B',
  score: initialScore('demo', 'A', 'B'),
  sequence: 0,
  paused: false,
  repeat: true,
  completedAt: null,
  nextBallAt: new Date(Date.now() + 60000),
};
const users = [],
  balls = [],
  picks = [],
  messages = [],
  outbox = [],
  audits = [];
const clone = (x) => structuredClone(x);
const unique = () => Object.assign(new Error('duplicate'), { code: 'P2002' });
const dataOf = (arr, data) => {
  const row = { id: randomUUID(), createdAt: new Date(), ...data };
  arr.push(row);
  return clone(row);
};
const eq = (row, where) =>
  Object.entries(where || {}).every(([k, v]) => {
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('gt' in v && !(row[k] > v.gt)) return false;
      if ('lte' in v && !(row[k] <= v.lte)) return false;
      if ('in' in v && !v.in.includes(row[k])) return false;
      if ('not' in v && row[k] === v.not) return false;
      return true;
    }
    return row[k] === v;
  });
let pauseReplay = null;
let signalReplay = null;
const db = {
  $queryRaw: async () => [],
  match: {
    findUnique: async ({ where }) => (where.id === m.id ? clone(m) : null),
    findUniqueOrThrow: async () => clone(m),
    findFirst: async () => clone(m),
    findMany: async ({ where }) =>
      where?.nextBallAt ? (m.nextBallAt <= new Date() ? [{ id: m.id }] : []) : [clone(m)],
    update: async ({ data }) => Object.assign(m, clone(data)),
  },
  user: {
    findUnique: async ({ where }) => clone(users.find((u) => eq(u, where)) || null),
    create: async ({ data, select }) => {
      if (users.some((u) => u.email === data.email)) throw unique();
      const row = dataOf(users, {
        points: 0,
        suspended: false,
        authSubject: null,
        ...data,
      });
      return select
        ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k]]))
        : row;
    },
    findMany: async ({ where }) => users.filter((u) => eq(u, where)),
  },
  ballEvent: {
    create: async ({ data }) => dataOf(balls, data),
    findMany: async ({ where, take }) => {
      const rows = clone(balls.filter((b) => eq(b, where)).slice(0, take));
      if (pauseReplay && where.sequence?.gt === 2) {
        signalReplay?.();
        await pauseReplay;
      }
      return rows;
    },
    findFirst: async () => null,
  },
  prediction: { findMany: async () => [], updateMany: async () => ({ count: 0 }) },
  overPrediction: { findMany: async () => [] },
  matchOverPick: {
    create: async ({ data }) => {
      if (
        picks.some((p) =>
          ['userId', 'matchId', 'game', 'innings', 'over'].every((k) => p[k] === data[k]),
        )
      )
        throw unique();
      return dataOf(picks, { points: null, actual: null, ...data });
    },
    updateMany: async ({ where, data }) => {
      const affected = picks.filter((p) => eq(p, where));
      affected.forEach((p) => Object.assign(p, data));
      return { count: affected.length };
    },
    findMany: async ({ where }) => clone(picks.filter((p) => eq(p, where))),
    groupBy: async ({ where }) => {
      const map = new Map();
      for (const p of picks.filter((x) => eq(x, where))) {
        const r = map.get(p.userId) || {
          userId: p.userId,
          _sum: { points: 0 },
          _count: { _all: 0 },
        };
        r._sum.points += p.points;
        r._count._all++;
        map.set(p.userId, r);
      }
      return [...map.values()].sort((a, b) => b._sum.points - a._sum.points);
    },
  },
  matchChat: {
    count: async ({ where }) => messages.filter((x) => eq(x, where)).length,
    create: async ({ data }) => dataOf(messages, data),
    findMany: async ({ where }) => clone(messages.filter((x) => eq(x, where)).reverse()),
  },
  audit: { create: async ({ data }) => dataOf(audits, data) },
  eventOutbox: {
    create: async ({ data }) =>
      dataOf(outbox, { publishedAt: null, settledAt: null, ...data }),
    findMany: async ({ where }) =>
      clone(outbox.filter((x) => ('settledAt' in where ? !x.settledAt : !x.publishedAt))),
    update: async ({ where, data }) =>
      Object.assign(
        outbox.find((x) => x.id === where.id),
        data,
      ),
  },
};
let lock = Promise.resolve();
db.$transaction = (fn) => {
  const next = lock.then(() => fn(db));
  lock = next.catch(() => {});
  return next;
};
const hub = new NativeHub(db);
const hub2 = new NativeHub(db);
const secondServer = require('node:http').createServer();
const service = Object.create(LiveService.prototype);
Object.assign(service, {
  db,
  native: hub,
  gateway: { broadcast: () => {} },
  pub: {
    publish: async (channel, message) => {
      const p = JSON.parse(message);
      if (channel.endsWith(':contract')) {
        hub.message(p.matchId, p.message);
        hub2.message(p.matchId, p.message);
      } else {
        hub.broadcast(p);
        hub2.broadcast(p);
      }
    },
  },
  log: console,
  running: false,
});
const live = {
  deliverDemo: service.deliverDemo.bind(service),
  publishMatch: async (id, p) => {
    hub.message(id, p);
    hub2.message(id, p);
  },
};
class TestHealth {
  health() {
    return { status: 'ok' };
  }
}
Controller()(TestHealth);
Get('health')(
  TestHealth.prototype,
  'health',
  Object.getOwnPropertyDescriptor(TestHealth.prototype, 'health'),
);
class TestModule {}
Module({
  controllers: [TestHealth, AuthController, MatchController, MatchContractController],
  providers: [
    { provide: Db, useValue: db },
    { provide: LiveService, useValue: live },
    { provide: NativeHub, useValue: hub },
    { provide: FastScoreService, useValue: { latest: async () => null } },
    { provide: SportmonksService, useValue: { requestDetail: () => {} } },
    AuthGuard,
    AuthService,
  ],
})(TestModule);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const app = await NestFactory.create(TestModule, { logger: false });
  const clients = [];
  try {
    app.setGlobalPrefix('api');
    await app.init();
    hub.attach(app.getHttpServer());
    await app.listen(0, '127.0.0.1');
    hub2.attach(secondServer);
    await new Promise((r) => secondServer.listen(0, '127.0.0.1', r));
    const secondOrigin = 'ws://127.0.0.1:' + secondServer.address().port;
    const origin = await app.getUrl(),
      socketOrigin = origin.replace(/^http/, 'ws');
    const call = async (path, body, token) => {
      const r = await fetch(origin + '/api' + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: r.status, data: await r.json() };
    };
    const ok = async (path, body, token) => {
      const r = await call(path, body, token);
      assert.ok(r.status >= 200 && r.status < 300, JSON.stringify(r));
      return r.data;
    };
    await app.get(AuthService).provisionAdmin();
    const admin = await ok('/auth/login', {
      email: process.env.AUTH_ADMIN_EMAIL,
      password: process.env.AUTH_ADMIN_PASSWORD,
    });
    // Unique IDs and no client-selected role.
    const fan = await ok('/auth/signup', {
      email: 'fan@example.test',
      name: 'Fan',
      password: 'password123',
      role: 'ADMIN',
    });
    const other = await ok('/auth/signup', {
      email: 'other@example.test',
      name: 'Other',
      password: 'password123',
    });
    assert.equal(fan.user.role, 'FAN');
    assert.equal(admin.user.role, 'ADMIN');
    assert.ok(!fan.user.passwordHash);
    assert.equal(
      (await call('/auth/login', { email: fan.user.email, password: 'wrong' })).status,
      401,
    );
    assert.equal(
      (
        await call('/auth/signup', {
          email: fan.user.email,
          name: 'Again',
          password: 'password123',
        })
      ).status,
      409,
    );
    assert.equal((await call('/matches/demo/simulate', {}, fan.token)).status, 403);
    assert.equal((await call('/matches/demo/simulate', {})).status, 401);
    assert.equal((await ok('/health')).status, 'ok');
    assert.ok((await ok('/matches')).some((x) => x.id === 'demo'));
    const concurrent = await Promise.all(
      Array.from({ length: 4 }, () =>
        call(
          '/matches/demo/predictions',
          { innings: 1, over: 1, bucket: '0-5' },
          fan.token,
        ),
      ),
    );
    assert.equal(concurrent.filter((x) => x.status === 201).length, 1);
    assert.equal(concurrent.filter((x) => x.status === 409).length, 3);
    assert.equal((await call('/matches/demo/simulate', {}, 'invalid')).status, 401);
    const payload = Buffer.from(JSON.stringify({ sub: fan.user.id, exp: 1 })).toString(
      'base64url',
    );
    const expired =
      'kb1.' +
      payload +
      '.' +
      require('node:crypto')
        .createHmac('sha256', process.env.AUTH_JWT_SECRET)
        .update(payload)
        .digest('base64url');
    assert.equal(
      (
        await call(
          '/matches/demo/predictions',
          { innings: 1, over: 1, bucket: '0-5' },
          expired,
        )
      ).status,
      401,
    );
    await ok(
      '/matches/demo/predictions',
      { innings: 1, over: 1, bucket: '6-10' },
      other.token,
    );
    assert.equal(
      (
        await call(
          '/matches/demo/predictions',
          { innings: 1, over: 1, bucket: '11+' },
          fan.token,
        )
      ).status,
      409,
    );
    function client(since = 0, endpoint = socketOrigin) {
      return new Promise((resolve, reject) => {
        const ws = new WebSocket(endpoint + '/ws?matchId=demo&since=' + since);
        const state = { ws, balls: [], chat: [] };
        clients.push(ws);
        ws.on('message', (raw) => {
          const p = JSON.parse(raw);
          if (p.type === 'ball') state.balls.push({ ...p, received: Date.now() });
          if (p.type === 'chat') state.chat.push(p);
        });
        ws.once('open', () => resolve(state));
        ws.once('error', reject);
      });
    }
    const peers = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        client(0, i % 2 ? secondOrigin : socketOrigin),
      ),
    );
    const extra = await client();
    await delay(60);
    const waitUntil = async (fn, timeout = 2500) => {
      const end = Date.now() + timeout;
      while (!fn()) {
        if (Date.now() > end) throw Error('Timed out waiting for event');
        await delay(10);
      }
    };
    const random = Math.random;
    const latencies = [];
    async function delivery(value, active = peers) {
      Math.random = () => value;
      try {
        const r = await ok('/matches/demo/simulate', {}, admin.token);
        const start = Date.parse(r.ball.createdAt);
        await service.tick();
        await waitUntil(
          () => active.every((p) => p.balls.some((b) => b.seq === r.seq)),
          1000,
        );
        for (const p of active) {
          const b = p.balls.find((b) => b.seq === r.seq);
          latencies.push(b.received - start);
          assert.ok(b.received - start < 1000);
          assert.equal(p.balls.filter((x) => x.seq === r.seq).length, 1);
          assert.ok(p.balls.every((x, i) => i === 0 || x.seq === p.balls[i - 1].seq + 1));
          assert.equal(b.seq, r.seq);
        }
        await service.settlePending();
        return r;
      } finally {
        Math.random = random;
      }
    }
    await delivery(0.97); // wide before the first legal delivery still locks the over
    assert.equal(m.score.legalBalls, 0);
    assert.equal(m.score.runs, 1);
    assert.equal(
      (
        await call(
          '/matches/demo/predictions',
          { innings: 1, over: 1, bucket: '0-5' },
          admin.token,
        )
      ).status,
      409,
    );
    await waitUntil(() => extra.balls.some((b) => b.seq === 1));
    extra.ws.close();
    for (let i = 0; i < 6; i++) await delivery(0.01, peers);
    assert.deepEqual(
      picks.map((p) => p.points),
      [10, 3],
    );
    assert.equal(m.score.legalBalls, 6);
    await service.settlePending();
    assert.deepEqual(
      picks.map((p) => p.points),
      [10, 3],
    );
    const ranking = await ok('/matches/demo/leaderboard');
    assert.deepEqual(
      ranking.map((r) => r.points),
      [10, 3],
    );
    const late = await client(1);
    await waitUntil(() => late.balls.length === 6);
    assert.deepEqual(
      late.balls.map((b) => b.seq),
      [2, 3, 4, 5, 6, 7],
    );
    const rest = await ok('/matches/demo/balls?since=1');
    assert.deepEqual(
      rest.balls.map((b) => b.seq),
      [2, 3, 4, 5, 6, 7],
    );
    // Force a live delivery during initial replay. It must follow the historical balls.
    let releaseReplay;
    pauseReplay = new Promise((r) => (releaseReplay = r));
    const started = new Promise((r) => (signalReplay = r));
    const replay = client(2);
    await started;
    await delivery(0.6, peers);
    releaseReplay();
    pauseReplay = null;
    const joining = await replay;
    await waitUntil(() => joining.balls.length === 6);
    assert.deepEqual(
      joining.balls.map((b) => b.seq),
      [3, 4, 5, 6, 7, 8],
    );
    assert.equal(
      (await call('/matches/demo/chat', { text: 'kill yourself' }, fan.token)).status,
      422,
    );
    assert.equal(
      (await call('/matches/demo/chat', { text: 'Good game' }, fan.token)).status,
      503,
    );
    process.env.AI_API_KEY = 'test-only';
    process.env.AI_API_URL = 'https://mock-ai.invalid/chat';
    assert.equal(
      (await call('/matches/demo/chat', { text: 'disguised insult' }, fan.token)).status,
      422,
    );
    const parallel = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        call('/matches/demo/chat', { text: 'Great game ' + i }, fan.token),
      ),
    );
    assert.equal(parallel.filter((x) => x.status === 201).length, 5);
    assert.equal(parallel.filter((x) => x.status === 429).length, 1);
    assert.equal(
      (await call('/matches/demo/chat', { text: 'Sixth message' }, fan.token)).status,
      429,
    );
    await waitUntil(() => peers.every((p) => p.chat.length === 5));
    assert.equal((await ok('/matches/demo/chat')).length, 5);
    assert.match(
      (await ok('/matches/demo/ask', { question: 'Who is the top scorer?' })).answer,
      /runs/,
    );
    assert.match(
      (await ok('/matches/demo/ask', { question: 'What is the weather on Mars?' }))
        .answer,
      /cannot answer/i,
    );
    assert.equal(bucketPoints('0-5', '11+'), 0);
    // Real scheduler ticks without an admin trigger: the match remains alive.
    const scheduledBefore = m.sequence,
      timer = setInterval(() => void service.tick(), 100);
    try {
      await waitUntil(() => m.sequence >= scheduledBefore + 2, 6500);
      await waitUntil(() =>
        peers.every((p) => p.balls.some((b) => b.seq === scheduledBefore + 2)),
      );
      const t = balls.filter((b) => b.sequence > scheduledBefore);
      assert.ok(t[1].createdAt - t[0].createdAt <= 3100);
    } finally {
      clearInterval(timer);
    }

    console.log(
      'PASS exact HTTP contract, email credentials, admin denial, over locking (including wides), 10/3 settlement, chat rate limit and moderation, grounded Q&A.',
    );
    console.log(
      'PASS 50 actual WebSocket clients across two hubs; ordered fan-out, REST and reconnect replay (DB and Redis doubles).',
    );
    latencies.sort((a, b) => a - b);
    const q = (n) => latencies[Math.ceil(latencies.length * n) - 1];
    console.log(
      JSON.stringify(
        {
          environment: 'local DB/broker doubles, same host clock',
          samples: latencies.length,
          p50: q(0.5),
          p95: q(0.95),
          p99: q(0.99),
          max: q(1),
          missing: 0,
          duplicates: 0,
          delayed: latencies.filter((x) => x >= 1000).length,
        },
        null,
        2,
      ),
    );
  } finally {
    for (const ws of clients) ws.terminate();
    hub2.onModuleDestroy();
    secondServer.close();
    await app.close();
  }
})().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
