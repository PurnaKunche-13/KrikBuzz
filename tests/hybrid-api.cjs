const assert = require('node:assert/strict');
const { advance, initialScore, DEMO_TEAMS } = require('../packages/contracts/simulation');
const { MatchContractController } = require('../apps/api/dist/match-contract.js');
const { visibleMatch } = require('../apps/api/dist/data-mode.js');

(async () => {
  process.env.CRICKET_DATA_MODE = 'real';
  const [a, b] = DEMO_TEAMS;
  const match = {
    id: 'demo',
    source: 'demo',
    score: advance(initialScore('demo', a, b), 'WIDE', a, b),
    nextBallAt: new Date(Date.now() + 60000),
    repeat: true,
    paused: false,
  };
  let rows = [];
  const picks = [];
  const db = {
    match: {
      findUnique: async () => match,
      findMany: async () => rows,
    },
    matchOverPick: {
      findMany: async () => picks,
      create: async ({ data }) => {
        if (
          picks.some((p) =>
            ['userId', 'game', 'innings', 'over'].every((k) => p[k] === data[k]),
          )
        ) {
          throw { code: 'P2002' };
        }
        const p = { ...data, id: String(picks.length + 1) };
        picks.push(p);
        return p;
      },
    },
    $queryRaw: async () => [],
    $transaction: async (fn) => fn(db),
  };
  const controller = new MatchContractController(db, {});
  const req = { user: { id: 'fan' } };
  const body = { game: 1, innings: 1, over: 2, bucket: '6-10' };
  assert.equal(visibleMatch(match), true);
  assert.equal(visibleMatch({ id: 'other-demo', source: 'demo' }), false);
  const market = (await controller.picks('demo', req)).market;
  assert.equal(market.open, true);
  assert.equal(market.over, 2);
  assert.equal((await controller.predict('demo', req, body)).over, 2);
  const conflict = (e) => e.getStatus?.() === 409;
  await assert.rejects(controller.predict('demo', req, body), conflict);
  await assert.rejects(
    controller.predict('demo', { user: { id: 'new' } }, { ...body, game: 2 }),
    conflict,
  );
  rows = [
    {
      id: 'sm-123',
      source: 'sportmonks',
      paused: false,
      providerState: '1st Innings',
      lastSyncedAt: new Date(),
      score: { status: 'LIVE', scoreAvailable: true },
    },
  ];
  await assert.rejects(
    controller.predict('demo', { user: { id: 'new' } }, body),
    (e) => conflict(e) && /real live match/.test(e.message),
  );
  rows[0].providerState = 'NS';
  assert.equal((await controller.predict('demo', { user: { id: 'new' } }, body)).game, 1);
  console.log(
    'PASS hybrid real mode: canonical simulator, next-over authorization, duplicate and stale-game protection, real-live market gate.',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
