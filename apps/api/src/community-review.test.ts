import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CommunityController } from './community';
import { AdminController } from './fans';
import { validateDream, dreamRosters } from './community-games';

function harness() {
  const rows: any[] = [],
    actions: any[] = [],
    ledger: any[] = [],
    quiz: any[] = [];
  const matches = (row: any, where: any): boolean =>
    Object.entries(where).every(([k, v]: [string, any]) => {
      if (k === 'userId_kind_target') return matches(row, v);
      if (v && typeof v === 'object') {
        if ('in' in v) return v.in.includes(row[k]);
        if ('not' in v) return row[k] !== v.not;
        if ('lt' in v) return row[k] < v.lt;
      }
      return row[k] === v;
    });
  function model(collection: any[]) {
    const find = (where: any) => collection.find((x) => matches(x, where)) ?? null;
    const create = async ({ data }: any) => {
      const r = { id: 'id-' + (collection.length + 1), createdAt: new Date(), ...data };
      collection.push(r);
      return r;
    };
    return {
      findUnique: async ({ where }: any) => find(where),
      findFirst: async ({ where }: any) => find(where),
      findMany: async ({ where = {} }: any = {}) =>
        collection.filter((x) => matches(x, where)),
      groupBy: async ({ where }: any) => {
        const grouped = new Map<string, any>();
        for (const row of collection.filter((x) => matches(x, where))) {
          const key = JSON.stringify([row.target, row.value]);
          const entry = grouped.get(key) ?? {
            target: row.target,
            value: row.value,
            _count: 0,
          };
          entry._count++;
          grouped.set(key, entry);
        }
        return [...grouped.values()];
      },
      count: async ({ where }: any) => collection.filter((x) => matches(x, where)).length,
      create,
      update: async ({ where, data }: any) => Object.assign(find(where), data),
      updateMany: async ({ where, data }: any) => {
        const found = collection.filter((x) => matches(x, where));
        found.forEach((x) => Object.assign(x, data));
        return { count: found.length };
      },
      deleteMany: async ({ where }: any) => {
        for (let i = collection.length - 1; i >= 0; i--)
          if (matches(collection[i], where)) collection.splice(i, 1);
        return { count: 1 };
      },
      upsert: async ({ where, create: data, update }: any) =>
        find(where) ? Object.assign(find(where), update) : create({ data }),
    };
  }
  const db: any = {
    communityItem: model(rows),
    fanAction: model(actions),
    ledger: model(ledger),
    quizQuestion: model(quiz),
    practicePrediction: {
      findMany: async ({ where }: any) =>
        where.userId === 'author'
          ? [{ id: 'pick', status: 'CORRECT', points: 300, settledAt: new Date(1) }]
          : [],
    },
    dreamRoster: {
      findMany: async () => [
        {
          id: 'india',
          category: 'NATIONAL',
          competition: 'International',
          teamName: 'India',
          players: Array.from({ length: 13 }, (_, i) => 'India player ' + i),
        },
      ],
    },
    match: {
      findMany: async () => [
        {
          name: 'Twenty20 International · T20I',
          teamA: 'India',
          teamB: 'Sri Lanka',
          score: {
            lineup: [
              ...Array.from({ length: 11 }, (_, i) => ({
                name: 'India ' + i,
                team: 'India',
              })),
              ...Array.from({ length: 11 }, (_, i) => ({
                name: 'Sri Lanka ' + i,
                team: 'Sri Lanka',
              })),
            ],
          },
        },
      ],
    },
    $queryRaw: async () => [],
    $transaction: async (fn: any) => fn(db),
    audit: { create: async () => {} },
  };
  return {
    db,
    rows,
    actions,
    ledger,
    quiz,
    community: new CommunityController(db, { publishChat: async () => {} } as any),
    admin: new AdminController(db),
  };
}
const user = (id: string): any => ({ user: { id, name: id } });
const author = user('author');
test('community publishes immediately, checks abuse, and author can publish/delete older entries', async () => {
  const { community, rows } = harness();
  const post = await community.create(author, {
    kind: 'local',
    title: 'Attili match',
    detail: 'Saturday',
  });
  assert.equal(post.moderationStatus, 'APPROVED');
  assert.equal((await community.items('local')).length, 1);
  await assert.rejects(
    community.create(author, { kind: 'post', title: 'I will kill you' }),
  );
  await assert.rejects(community.delete(user('other'), post.id));
  rows[0].moderationStatus = 'PENDING';
  assert.equal((await community.items('local')).length, 0);
  await community.publish(author, post.id);
  assert.equal((await community.items('local')).length, 1);
  await community.delete(author, post.id);
  assert.equal((await community.items('local')).length, 0);
});
test('fan club charges once, counts the owner, caps at 20, restricts chat and permits leaving', async () => {
  const { community, ledger } = harness();
  const data = {
    kind: 'club',
    title: 'CSK fans',
    detail: 'Cricket club',
    requestId: 'ea25f290-84b8-4ae8-a582-a729546662e5',
  };
  await assert.rejects(community.create(user('poor'), data), /150 practice points/);
  const club: any = await community.create(author, data);
  assert.equal(club.wallet.available, 150);
  assert.equal(club.wallet.clubSpent, 150);
  await community.create(author, data);
  assert.equal(ledger.length, 1);
  await assert.rejects(community.mine(user('outsider'), 'chat', club.id), /Join/);
  await assert.rejects(
    community.create(user('outsider'), { kind: 'chat', title: 'Hi', parentId: club.id }),
    /Join/,
  );
  for (let i = 0; i < 19; i++)
    await community.action(user('member' + i), {
      kind: 'join',
      target: club.id,
      value: 'join',
    });
  const listed: any = (await community.items('club'))[0];
  assert.equal(listed.memberCount, 20);
  await community.action(user('member0'), {
    kind: 'join',
    target: club.id,
    value: 'join',
  });
  await assert.rejects(
    community.action(user('outsider'), { kind: 'join', target: club.id, value: 'join' }),
    /full/,
  );
  await community.create(user('member0'), {
    kind: 'chat',
    title: 'Go team',
    parentId: club.id,
  });
  assert.equal((await community.mine(author, 'chat', club.id)).length, 1);
  await community.leave(user('member0'), club.id);
  await assert.rejects(community.mine(user('member0'), 'chat', club.id));
  await community.action(user('outsider'), {
    kind: 'join',
    target: club.id,
    value: 'join',
  });
  await community.delete(author, club.id);
  assert.equal(ledger.length, 1);
  await assert.rejects(community.create(author, data), /already completed/);
});
test('poll counts distinct users, changes and removes votes, and enforces single/multiple options', async () => {
  const { community } = harness();
  const poll = await community.create(author, {
    kind: 'poll',
    title: 'Winner?',
    options: ['CSK', 'MI'],
    allowMultiple: false,
  });
  await community.vote(author, poll.id, { choices: ['CSK'] });
  await assert.rejects(community.vote(author, poll.id, { choices: ['CSK', 'MI'] }));
  await community.vote(author, poll.id, { choices: ['MI'] });
  assert.deepEqual((await community.votes(poll.id)).options, [
    { label: 'CSK', count: 0 },
    { label: 'MI', count: 1 },
  ]);
  await community.vote(author, poll.id, { choices: [] });
  assert.equal((await community.votes(poll.id)).voterCount, 0);
  const multi = await community.create(author, {
    kind: 'poll',
    title: 'Favorites?',
    options: ['CSK', 'MI', 'RCB'],
    allowMultiple: true,
  });
  await community.vote(author, multi.id, { choices: ['CSK', 'MI'] });
  const publicPolls: any[] = await community.items('poll');
  assert.equal(publicPolls.find((p) => p.id === multi.id).pollStats.voterCount, 1);
  assert.deepEqual(await community.pollSelections(author, multi.id), {
    [multi.id]: ['CSK', 'MI'],
  });
  const stats = await community.votes(multi.id);
  assert.equal(stats.voterCount, 1);
  assert.deepEqual(
    stats.options.map((x) => x.count),
    [1, 1, 0],
  );
  await assert.rejects(community.vote(author, multi.id, { choices: ['Invalid'] }));
});
test('Dream XI uses specific roster and rejects opposing team players', async () => {
  const { community, db } = harness();
  const rosters = await dreamRosters(db);
  const india = rosters.find((r) => r.id === 'india')!;
  const sl = rosters.find((r) => r.teamName === 'Sri Lanka')!;
  assert.equal(sl.players.length, 11);
  assert.ok(sl.players.every((p) => p.startsWith('Sri Lanka')));
  await assert.rejects(
    validateDream(db, india.id, [...india.players.slice(0, 10), sl.players[0]]),
  );
  const xi = await community.create(author, {
    kind: 'dream',
    title: 'India XI',
    rosterId: india.id,
    players: india.players.slice(0, 11),
  });
  assert.equal((xi.body as any).teamName, 'India');
});
test('admin publishes quiz, user cannot see answer or answer twice, new quiz replaces previous', async () => {
  const { community, admin, quiz } = harness();
  const q = await admin.publishQuiz({
    q: 'Players?',
    options: ['11', '12'],
    correctOption: '11',
  });
  quiz[0].deletedAt = null;
  const saved = (community as any).db.quizQuestion.findFirst;
  (community as any).db.quizQuestion.findFirst = async (args: any) => {
    const found = await saved(args);
    return found ? { id: found.id, q: found.q, options: found.options } : null;
  };
  const visible = await community.quiz();
  assert.equal('correctOption' in visible, false);
  assert.equal(
    ((await community.action(author, { kind: 'quiz', target: q.id, value: '11' })) as any)
      .value,
    'correct',
  );
  assert.equal(
    ((await community.action(author, { kind: 'quiz', target: q.id, value: '12' })) as any)
      .value,
    'correct',
  );
  const next = await admin.publishQuiz({
    q: 'Balls?',
    options: ['6', '8'],
    correctOption: '6',
  });
  quiz[1].deletedAt = null;
  await assert.rejects(
    community.action(author, { kind: 'quiz', target: q.id, value: '11' }),
  );
  await admin.deleteQuiz(next.id);
  assert.equal((await community.quiz()).id, null);
});
