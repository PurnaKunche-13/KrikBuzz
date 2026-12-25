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
const quiz = {
  id: 'quiz1',
  q: 'How many players?',
  options: ['11', '12'],
  correctOption: '11',
  active: true,
  deletedAt: null,
};
const posts = [];
const club = { id: 'club', kind: 'club', ownerId: 'owner', moderationStatus: 'APPROVED' };
const db = {
  quizQuestion: {
    findFirst: async ({ select }) =>
      Object.fromEntries(Object.keys(select).map((k) => [k, quiz[k]])),
    findMany: async () => [quiz],
  },
  dreamRoster: { findMany: async () => [] },
  communityItem: {
    create: async ({ data }) => {
      const row = { id: 'post' + posts.length, ...data };
      posts.push(row);
      return row;
    },
    findMany: async ({ where }) =>
      posts.filter(
        (r) => r.kind === where.kind && r.moderationStatus === where.moderationStatus,
      ),
    findUnique: async ({ where }) =>
      where.id === 'club' ? club : posts.find((p) => p.id === where.id) || null,
  },
  fanAction: { findUnique: async () => null, groupBy: async () => [] },
};
const auth = {
  authenticate: async (value) => {
    if (!['Bearer fan', 'Bearer admin'].includes(value))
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
