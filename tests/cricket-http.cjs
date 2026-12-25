// Real Nest routing + auth guard + controller logic. Use CRICKET_TEST_DATABASE_URL
// (disposable PostgreSQL database only) to execute the same suite against Prisma.
require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { Module, UnauthorizedException } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { PrismaClient } = require('@prisma/client');
const { Db } = require('../apps/api/dist/db');
const { AuthGuard, AuthService } = require('../apps/api/dist/auth');
const {
  CricketController,
  CricketAdminController,
} = require('../apps/api/dist/cricket-management');
const { readPracticeWallet } = require('../apps/api/dist/practice-wallet');
const { databaseDouble } = require('./cricket-db-double.cjs');
const url = process.env.CRICKET_TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasourceUrl: url }) : databaseDouble();
const mark = 'kb-test-' + randomUUID().slice(0, 8);
const users = {};
const auth = {
  authenticate: async (authorization) => {
    const user = users[authorization?.replace('Bearer ', '')];
    if (!user) throw new UnauthorizedException('Sign in');
    return user;
  },
};
class TestModule {}
Module({
  controllers: [CricketController, CricketAdminController],
  providers: [
    AuthGuard,
    { provide: Db, useValue: db },
    { provide: AuthService, useValue: auth },
  ],
})(TestModule);
const stamp = (offset) => new Date(Date.now() + offset * 86400000).toISOString();
async function main() {
  if (url) {
    if (process.env.CRICKET_TEST_ALLOW_MIGRATIONS !== 'yes')
      throw Error(
        'Set CRICKET_TEST_ALLOW_MIGRATIONS=yes only for a disposable test database',
      );
    execFileSync(
      process.execPath,
      [
        require.resolve('prisma/build/index.js'),
        'migrate',
        'deploy',
        '--schema',
        path.resolve(__dirname, '../apps/api/prisma/schema.prisma'),
      ],
      {
        env: { ...process.env, DATABASE_URL: url },
        stdio: 'inherit',
      },
    );
    assert.equal(
      await db.cricketTournament.count({
        where: {
          id: {
            in: [
              ...Array.from(
                { length: 7 },
                (_, i) => 'cricket-international-' + String(i + 1).padStart(2, '0'),
              ),
              ...Array.from(
                { length: 13 },
                (_, i) => 'cricket-franchise-' + String(i + 1).padStart(2, '0'),
              ),
              ...Array.from(
                { length: 5 },
                (_, i) => 'cricket-women-' + String(i + 1).padStart(2, '0'),
              ),
              ...Array.from(
                { length: 9 },
                (_, i) => 'cricket-domestic-' + String(i + 1).padStart(2, '0'),
              ),
            ],
          },
        },
      }),
      34,
    );
  }
  for (const [key, role] of [
    ['admin', 'ADMIN'],
    ['fan', 'FAN'],
    ['fan2', 'FAN'],
  ]) {
    const user = await db.user.create({
      data: {
        email: mark + '-' + key + '@example.invalid',
        name: mark + '-' + key,
        passwordHash: 'test-disabled',
        role,
      },
    });
    users[key] = user;
  }
  const app = await NestFactory.create(TestModule, { logger: false });
  await app.listen(0, '127.0.0.1');
  const origin = await app.getUrl();
  async function call(endpoint, method = 'GET', data, token = 'admin', expected = 200) {
    const response = await fetch(origin + endpoint, {
      method,
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    const raw = await response.text();
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      body = raw;
    }
    assert.equal(response.status, expected, method + ' ' + endpoint + ': ' + raw);
    return body;
  }
  const admin = '/admin/cricket/';
  const pub = '/cricket/';
  const create = (resource, data) => call(admin + resource, 'POST', data, 'admin', 201);
  const update = (resource, id, data) => call(admin + resource + '/' + id, 'PUT', data);
  const remove = (resource, id) => call(admin + resource + '/' + id, 'DELETE');
  const get = (resource, q = '') => call(admin + resource + q);
  const seed = {
    name: mark + ' tournament',
    shortName: 'KB',
    category: 'FRANCHISE',
    format: 'T20',
    logoUrl: '',
    active: true,
    startDate: null,
    endDate: null,
  };
  try {
    await call(admin + 'overview', 'GET', undefined, '', 401);
    await call(admin + 'overview', 'GET', undefined, 'fan', 403);
    await call(admin + 'tournaments', 'POST', seed, 'fan', 403);
    await call(
      admin + 'tournaments',
      'POST',
      { ...seed, startDate: '2027-02-30' },
      'admin',
      400,
    );
    const tournament = await create('tournaments', seed);
    assert.equal(
      (await get('tournaments', '?q=' + mark + '&category=FRANCHISE&size=1')).total,
      1,
    );
    assert.equal(
      (await call(pub + 'tournaments?q=' + mark, 'GET', undefined, '')).items[0].id,
      tournament.id,
    );
    const unused = await create('tournaments', { ...seed, name: mark + ' unused' });
    await update('tournaments', unused.id, {
      ...seed,
      name: mark + ' unused edited',
      active: false,
    });
    await create('tournaments/' + unused.id + '/archive', { archived: true });
    assert.equal((await get('tournaments', '?status=ARCHIVED&q=' + mark)).total, 1);
    await create('tournaments/' + unused.id + '/archive', { archived: false });
    await remove('tournaments', unused.id);
    const seasonInput = {
      tournamentId: tournament.id,
      name: mark,
      year: new Date().getFullYear(),
      status: 'ACTIVE',
      startDate: stamp(-1).slice(0, 10),
      endDate: stamp(30).slice(0, 10),
    };
    await call(
      admin + 'seasons',
      'POST',
      { ...seasonInput, endDate: stamp(-2).slice(0, 10) },
      'admin',
      400,
    );
    const season = await create('seasons', seasonInput);
    await update('seasons', season.id, { ...seasonInput, name: mark + ' updated' });
    await call(admin + 'tournaments/' + tournament.id, 'DELETE', undefined, 'admin', 409);
    assert.equal(
      (await call(pub + 'seasons?tournamentId=' + tournament.id, 'GET', undefined, ''))
        .total,
      1,
    );
    const otherSeason = await create('seasons', {
      ...seasonInput,
      name: mark + ' later',
      status: 'UPCOMING',
    });
    const teamA = await create('teams', {
      name: mark + ' A',
      shortName: 'A',
      country: 'India',
      logoUrl: '',
    });
    const teamB = await create('teams', {
      name: mark + ' B',
      shortName: 'B',
      country: 'Sri Lanka',
      logoUrl: '',
    });
    await update('teams', teamB.id, {
      name: mark + ' B revised',
      shortName: 'B',
      country: 'Sri Lanka',
      logoUrl: 'https://example.invalid/b.png',
    });
    const a = await create('participations', { seasonId: season.id, teamId: teamA.id });
    const b = await create('participations', { seasonId: season.id, teamId: teamB.id });
    const other = await create('participations', {
      seasonId: otherSeason.id,
      teamId: teamA.id,
    });
    assert.equal(
      (await call(pub + 'participations?seasonId=' + season.id, 'GET', undefined, ''))
        .total,
      2,
    );
    assert.equal((await get('participations', '?teamId=' + teamA.id)).total, 2);
    const playerInput = {
      nationality: 'India',
      role: 'BATTER',
      availability: 'AVAILABLE',
      photoUrl: '',
    };
    const p1 = await create('players', { ...playerInput, name: mark + ' player 1' });
    const p2 = await create('players', {
      ...playerInput,
      name: mark + ' player 2',
      role: 'BOWLER',
    });
    const p3 = await create('players', {
      ...playerInput,
      name: mark + ' injured',
      availability: 'INJURED',
    });
    const p4 = await create('players', { ...playerInput, name: mark + ' unrelated' });
    const temp = await create('players', { ...playerInput, name: mark + ' temporary' });
    await update('players', temp.id, {
      ...playerInput,
      name: mark + ' temporary updated',
      availability: 'UNAVAILABLE',
    });
    await remove('players', temp.id);
    await create('players/import', {
      rows: [{ ...playerInput, name: mark + ' imported' }],
    });
    await call(
      admin + 'players/import',
      'POST',
      { rows: [{ ...playerInput, name: mark + ' imported' }] },
      'admin',
      409,
    );
    await call(
      admin + 'players/import',
      'POST',
      { rows: [{ ...playerInput, role: 'INVALID', name: 'bad' }] },
      'admin',
      400,
    );
    await create('squads', { participationId: a.id, playerIds: [p1.id, p3.id] });
    await create('squads', { participationId: b.id, playerIds: [p2.id] });
    await create('squads', { participationId: other.id, playerIds: [p4.id, p1.id] });
    assert.equal(
      (await call(pub + 'squads?participationId=' + a.id, 'GET', undefined, '')).total,
      2,
    );
    assert.equal(
      (await call(pub + 'squads?participationId=' + b.id, 'GET', undefined, '')).items[0]
        .player.id,
      p2.id,
    );
    await call(
      admin + 'squads',
      'POST',
      { participationId: b.id, playerIds: [p1.id] },
      'admin',
      409,
    );
    const rules = {
      name: mark + ' Dream',
      seasonId: season.id,
      participationIds: [a.id, b.id],
      minPlayers: 2,
      maxPlayers: 3,
      maxPerTeam: 2,
      requireCaptain: true,
      requireVice: true,
      deadline: stamp(2),
    };
    await call(
      admin + 'events',
      'POST',
      { ...rules, participationIds: [a.id, other.id] },
      'admin',
      400,
    );
    const event = await create('events', rules);
    await update('events', event.id, { ...rules, name: mark + ' Final' });
    assert.equal(
      (await call(pub + 'events?seasonId=' + season.id, 'GET', undefined, '')).total,
      0,
    );
    await create('events/' + event.id + '/status', { action: 'PUBLISH' });
    assert.equal(
      (await call(pub + 'events?seasonId=' + season.id, 'GET', undefined, '')).total,
      1,
    );
    assert.equal(
      (await call(pub + 'events/' + event.id, 'GET', undefined, '')).id,
      event.id,
    );
    await call(admin + 'events/' + event.id, 'PUT', rules, 'admin', 409);
    await update('tournaments', tournament.id, { ...seed, active: false });
    assert.equal(
      (await call(pub + 'events?seasonId=' + season.id, 'GET', undefined, '')).total,
      0,
    );
    await call(pub + 'events/' + event.id, 'GET', undefined, '', 404);
    await update('tournaments', tournament.id, seed);
    const entry = {
      eventId: event.id,
      playerIds: [p1.id, p2.id],
      captainId: p1.id,
      viceCaptainId: p2.id,
    };
    await call(pub + 'entries', 'POST', entry, '', 401);
    await call(
      pub + 'entries',
      'POST',
      { ...entry, playerIds: [p1.id, p4.id], viceCaptainId: p4.id },
      'fan',
      400,
    );
    await call(
      pub + 'entries',
      'POST',
      { ...entry, playerIds: [p1.id, p3.id], viceCaptainId: p3.id },
      'fan',
      400,
    );
    await call(pub + 'entries', 'POST', { ...entry, viceCaptainId: p1.id }, 'fan', 400);
    const saved = await call(pub + 'entries', 'POST', entry, 'fan', 201);
    assert.equal(saved.snapshot.players[0].teamName, teamA.name);
    const saved2 = await call(pub + 'entries', 'POST', entry, 'fan2', 201);
    assert.equal((await call(pub + 'entries', 'GET', undefined, 'fan')).total, 1);
    await create('squads', { participationId: b.id, playerIds: [p1.id], transfer: true });
    const historical = await get('squads', '?participationId=' + a.id + '&history=true');
    assert.ok(historical.items.find((row) => row.playerId === p1.id).removedAt);
    assert.equal(
      (await call(pub + 'entries', 'GET', undefined, 'fan')).items[0].snapshot.players[0]
        .teamName,
      teamA.name,
    );
    const old = await get('squads', '?participationId=' + other.id);
    assert.equal(old.total, 2, 'transfer does not affect another season');
    await create('events/' + event.id + '/status', { action: 'LOCK' });
    await call(pub + 'entries', 'POST', entry, 'fan', 409);
    await update('entries', saved.id + '/award', { points: 55 });
    await create('events/' + event.id + '/status', {
      action: 'REOPEN',
      deadline: stamp(3),
    });
    assert.equal(
      (await get('entries', '?eventId=' + event.id)).items.find(
        (row) => row.id === saved.id,
      ).awardPoints,
      null,
    );
    await create('events/' + event.id + '/status', { action: 'LOCK' });
    await update('entries', saved.id + '/award', { points: 55 });
    const privateEntry = (await call(pub + 'entries', 'GET', undefined, 'fan')).items[0];
    assert.equal(privateEntry.points, null);
    assert.equal(Object.hasOwn(privateEntry, 'awardPoints'), false);
    await call(
      admin + 'events/' + event.id + '/results',
      'POST',
      undefined,
      'admin',
      400,
    );
    await update('entries', saved2.id + '/award', { points: 0 });
    await create('events/' + event.id + '/results');
    assert.equal((await readPracticeWallet(db, users.fan.id)).wallet.available, 55);
    assert.equal(
      (await call(pub + 'entries', 'GET', undefined, 'fan')).items[0].points,
      55,
    );
    await create('events/' + event.id + '/results');
    assert.equal((await readPracticeWallet(db, users.fan.id)).wallet.available, 55);
    assert.equal(
      await db.ledger.count({
        where: { userId: users.fan.id, kind: 'PRACTICE_DREAM_AWARD' },
      }),
      1,
    );
    await call(
      admin + 'events/' + event.id + '/status',
      'POST',
      { action: 'CANCEL' },
      'admin',
      409,
    );
    await call(
      admin + 'entries/' + saved.id + '/award',
      'PUT',
      { points: 99 },
      'fan',
      403,
    );
    const expired = await create('events', { ...rules, name: mark + ' expired' });
    await create('events/' + expired.id + '/status', { action: 'PUBLISH' });
    await db.dreamEvent.update({
      where: { id: expired.id },
      data: { deadline: new Date(Date.now() - 1000) },
    });
    await call(pub + 'events/' + expired.id, 'GET', undefined, '', 404);
    await call(pub + 'entries', 'POST', { ...entry, eventId: expired.id }, 'fan', 409);
    await create('events/' + expired.id + '/results');
    const cancel = await create('events', { ...rules, name: mark + ' cancelled' });
    await create('events/' + cancel.id + '/status', { action: 'CANCEL' });
    const bSquad = await get('squads', '?participationId=' + b.id);
    await remove('squads', bSquad.items.find((row) => row.playerId === p1.id).id);
    await create('players/' + p3.id + '/archive', { archived: true });
    await create('players/' + p3.id + '/archive', { archived: false });
    await call(admin + 'players/' + p3.id, 'DELETE', undefined, 'admin', 409);
    await remove('participations', a.id);
    await call(
      admin + 'teams/' + teamA.id + '/archive',
      'POST',
      { archived: true },
      'admin',
      409,
    );
    await remove('participations', other.id);
    await create('teams/' + teamA.id + '/archive', { archived: true });
    await create('teams/' + teamA.id + '/archive', { archived: false });
    await update('seasons', season.id, {
      ...seasonInput,
      name: mark + ' updated',
      status: 'COMPLETED',
    });
    await call(
      admin + 'squads',
      'POST',
      { participationId: b.id, playerIds: [p4.id] },
      'admin',
      400,
    );
    const stats = await get('overview');
    assert.ok(
      stats.totalTournaments >= 1 &&
        stats.teams >= 2 &&
        stats.players >= 5 &&
        stats.publishedEvents >= 1 &&
        stats.submissions >= 2,
    );
    assert.ok(
      (await db.audit.count({
        where: { actorId: users.admin.id, action: { contains: 'CRICKET_' } },
      })) >= 20,
    );
    console.log(
      'PASS cricket HTTP CRUD, admin authorization, scoped squads, historical transfers, published event rules, private entries, idempotent practice awards and audit records (' +
        (url ? 'real PostgreSQL' : 'relational test doubles') +
        ').',
    );
  } finally {
    await app.close();
  }
}
main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (url) await db.$disconnect();
  });
