// Exercise the actual compiled Nest endpoints and authorization with isolated doubles.
require('reflect-metadata');
const assert = require('node:assert/strict');
const { Module, UnauthorizedException } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { Db } = require('../apps/api/dist/db');
const { AuthGuard, AuthService } = require('../apps/api/dist/auth');
const { LiveService } = require('../apps/api/dist/live');
const { CommunityController } = require('../apps/api/dist/community');
const { AdminController } = require('../apps/api/dist/fans');
let quiz = {
  id: 'quiz1',
  q: 'How many players?',
  options: ['11', '12'],
  correctOption: '11',
  active: true,
  deletedAt: null,
};
const posts = [];
const club = {
  id: 'club',
  kind: 'club',
  ownerId: 'owner',
  body: { title: 'CSK fans' },
  moderationStatus: 'APPROVED',
};
const memberIds = new Set(['member']);
const db = {
  quizQuestion: {
    findFirst: async ({ select }) =>
      Object.fromEntries(Object.keys(select).map((k) => [k, quiz[k]])),
    findMany: async () => [quiz],
    updateMany: async () => {
      quiz.active = false;
      return { count: 1 };
    },
    create: async ({ data }) => {
      quiz = { ...data, id: 'quiz2', deletedAt: null };
      return quiz;
    },
  },
  dreamRoster: { findMany: async () => [] },
  communityItem: {
    create: async ({ data }) => {
      const row = { id: 'post' + posts.length, createdAt: new Date(), ...data };
      posts.push(row);
      return row;
    },
    upsert: async ({ where, create }) => {
      const existing = posts.find((r) => r.id === where.id);
      if (existing) return existing;
      const row = { createdAt: new Date(), ...create };
      posts.push(row);
      return row;
    },
    findMany: async ({ where, orderBy, take, select }) => {
      let rows = posts.filter(
        (r) =>
          r.kind === where.kind &&
          (typeof where.moderationStatus === 'string'
            ? r.moderationStatus === where.moderationStatus
            : where.moderationStatus.in.includes(r.moderationStatus)) &&
          (where.parentId === undefined || r.parentId === where.parentId) &&
          (!where.ownerId || r.ownerId === where.ownerId) &&
          (!where.OR ||
            where.OR.some((condition) =>
              condition.createdAt.lt
                ? r.createdAt < condition.createdAt.lt
                : +r.createdAt === +condition.createdAt && r.id < condition.id.lt,
            )),
      );
      if (Array.isArray(orderBy))
        rows.sort((a, b) => +b.createdAt - +a.createdAt || b.id.localeCompare(a.id));
      rows = rows.slice(0, take ?? rows.length);
      return select
        ? rows.map((row) =>
            Object.fromEntries(Object.keys(select).map((key) => [key, row[key]])),
          )
        : rows;
    },
    findUnique: async ({ where }) =>
      where.id === 'club' ? club : posts.find((p) => p.id === where.id) || null,
  },
  fanAction: {
    findUnique: async ({ where }) =>
      memberIds.has(where.userId_kind_target.userId) &&
      where.userId_kind_target.target === 'club'
        ? { kind: 'join' }
        : null,
    count: async () => memberIds.size,
    groupBy: async () => [],
  },
  $queryRaw: async () => [],
  $transaction: async (fn) => fn(db),
};
const auth = {
  authenticate: async (value) => {
    if (!['Bearer fan', 'Bearer admin', 'Bearer owner', 'Bearer member'].includes(value))
      throw new UnauthorizedException();
    return {
      id: value.slice(7),
      name: 'Test account',
      role: value === 'Bearer admin' ? 'ADMIN' : 'FAN',
    };
  },
};
class TestModule {}
Module({
  controllers: [CommunityController, AdminController],
  providers: [
    { provide: Db, useValue: db },
    { provide: LiveService, useValue: { publishChat: async () => {} } },
    { provide: AuthService, useValue: auth },
    AuthGuard,
  ],
})(TestModule);
(async () => {
  const app = await NestFactory.create(TestModule, { logger: false });
  try {
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const call = (path, method = 'GET', token = '', body) =>
      fetch(origin + '/api' + path, {
        method,
        headers: {
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const visible = await (await call('/community/quiz')).json();
    assert.equal(visible.id, quiz.id);
    assert.equal('correctOption' in visible, false);
    assert.equal((await call('/admin/quiz')).status, 401);
    assert.equal((await call('/admin/quiz', 'GET', 'fan')).status, 403);
    assert.equal(
      (await call('/admin/quiz', 'POST', 'fan', { q: 'Invalid' })).status,
      403,
    );
    assert.equal(
      (await call('/admin/rosters', 'POST', 'fan', { teamName: 'Invalid' })).status,
      403,
    );
    assert.equal((await call('/admin/quiz', 'GET', 'admin')).status, 200);
    const published = await call('/admin/quiz', 'POST', 'admin', {
      q: 'Legal balls in an over?',
      options: ['5', '6', '7'],
      correctOption: '6',
    });
    assert.equal(published.status, 201, await published.clone().text());
    const activeQuiz = await (await call('/community/quiz')).json();
    assert.equal(activeQuiz.q, 'Legal balls in an over?');
    assert.equal('correctOption' in activeQuiz, false);

    assert.equal(
      (await call('/community/items', 'POST', '', { kind: 'local', title: 'Match' }))
        .status,
      401,
    );
    const post = await call('/community/items', 'POST', 'fan', {
      kind: 'local',
      title: 'Match',
      detail: 'Venue',
    });
    assert.equal(post.status, 201, await post.clone().text());
    assert.equal((await post.json()).moderationStatus, 'APPROVED');
    const list = await (await call('/community/items?kind=local')).json();
    assert.equal(list.length, 1);
    assert.equal(
      (await call('/community/mine?kind=chat&parent=club', 'GET', 'fan')).status,
      403,
    );
    assert.equal((await call('/community/chat/club')).status, 401);
    assert.equal((await call('/community/chat/club', 'GET', 'fan')).status, 403);
    assert.equal(
      (await call('/community/pending?kind=chat&parent=club', 'GET', 'fan')).status,
      403,
    );
    assert.equal(
      (
        await call('/community/items', 'POST', 'fan', {
          kind: 'chat',
          parentId: 'club',
          title: 'Not allowed',
        })
      ).status,
      403,
    );
    for (let i = 0; i < 55; i++)
      posts.push({
        id: 'historic-' + String(i).padStart(2, '0'),
        ownerId: 'owner',
        ownerName: 'Owner',
        kind: 'chat',
        parentId: 'club',
        moderationStatus: 'APPROVED',
        body: { title: 'Message ' + i, detail: '' },
        createdAt: new Date(1700000000000 + i * 1000),
      });
    posts.push({
      id: 'other-room',
      ownerId: 'owner',
      ownerName: 'Owner',
      kind: 'chat',
      parentId: 'global',
      moderationStatus: 'APPROVED',
      body: { title: 'Not for this club' },
      createdAt: new Date(),
    });
    const response = await call('/community/chat/club', 'GET', 'member');
    assert.equal(response.status, 200, await response.clone().text());
    assert.match(response.headers.get('cache-control'), /no-store/);
    const page = await response.json();
    assert.equal(page.room.title, 'CSK fans');
    assert.equal(page.room.memberCount, 2);
    assert.equal(page.room.capacity, 20);
    assert.equal(page.rows.length, 50);
    assert.equal(page.rows[0].id, 'historic-05');
    assert.equal(page.rows[49].id, 'historic-54');
    assert.ok(page.nextCursor);
    const older = await (
      await call(
        '/community/chat/club?before=' + encodeURIComponent(page.nextCursor),
        'GET',
        'member',
      )
    ).json();
    assert.equal(older.rows.length, 5);
    assert.equal(older.nextCursor, null);
    assert.equal(
      (await call('/community/chat/club?before=bad', 'GET', 'member')).status,
      400,
    );
    const message = {
      kind: 'chat',
      parentId: 'club',
      title: 'Come on CSK!',
      requestId: 'aaef582f-5b71-4f95-9bd2-d908c3d845f8',
    };
    const result = await call('/community/items', 'POST', 'member', message);
    assert.equal(result.status, 201, await result.clone().text());
    const first = await result.json();
    const retry = await (
      await call('/community/items', 'POST', 'member', message)
    ).json();
    assert.equal(first.id, retry.id);
    assert.equal(posts.filter((p) => p.id === first.id).length, 1);
    memberIds.delete('member');
    assert.equal((await call('/community/chat/club', 'GET', 'member')).status, 403);
    assert.equal(
      (
        await call(
          '/community/chat/club?before=' + encodeURIComponent(page.nextCursor),
          'GET',
          'member',
        )
      ).status,
      403,
    );
    const poll = await call('/community/items', 'POST', 'fan', {
      kind: 'poll',
      title: 'Winner?',
      options: ['India', 'Sri Lanka'],
      allowMultiple: true,
    });
    assert.equal(poll.status, 201, await poll.clone().text());
    const polls = await (await call('/community/items?kind=poll')).json();
    assert.deepEqual(polls[0].pollStats, {
      allowMultiple: true,
      voterCount: 0,
      options: [
        { label: 'India', count: 0 },
        { label: 'Sri Lanka', count: 0 },
      ],
    });
    console.log(
      'PASS actual community HTTP routes; quiz answer privacy, admin authorization, public local posts, polls and members-only chat.',
    );
  } finally {
    await app.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
