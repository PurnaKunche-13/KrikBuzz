import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CricketDataController, SportmonksService } from './sportmonks';
import { pushSchema } from './feed-input';
const payload = {
  revision: 1,
  fixture: {
    id: 7,
    localteam_id: 1,
    visitorteam_id: 2,
    localteam: { name: 'Test A' },
    visitorteam: { name: 'Test B' },
    live: true,
    status: '1st Innings',
    runs: [{ team_id: 1, inning: 1, score: 4, wickets: 0, overs: '0.1' }],
    balls: [{ id: 1, ball: '0.1', score: { name: 'Four', runs: 4 } }],
    batting: [],
    bowling: [],
    lineup: [],
    scoreboards: [],
  },
};
test('push schema rejects invalid overs, mismatched teams and missing totals', () => {
  assert.ok(pushSchema.safeParse(payload).success);
  for (const patch of [{ overs: '2.9' }, { team_id: 11 }, { score: null }])
    assert.ok(
      !pushSchema.safeParse({
        ...payload,
        fixture: { ...payload.fixture, runs: [{ ...payload.fixture.runs[0], ...patch }] },
      }).success,
    );
});
test('authorized push publishes score and ball before persistence, rejects other matches', async () => {
  const secret = 'x'.repeat(40);
  Object.assign(process.env, {
    FEED_PUSH_SECRET: secret,
    PUSH_MATCH_IDS: 'sm-7',
    CRICKET_DATA_MODE: 'real',
  });
  const order: string[] = [];
  const svc = new SportmonksService(
    {} as any,
    {
      publish: async (p: any) => {
        order.push('push');
        assert.equal(p.match.score.runs, 4);
        assert.deepEqual(p.match.score.recentChips, ['4']);
        return true;
      },
    } as any,
  );
  (svc as any).ingest = async () => {
    order.push('persist');
  };
  const controller = new CricketDataController(svc);
  await assert.rejects(controller.push(undefined, payload), /Unauthorized/);
  await assert.rejects(
    controller.push('Bearer ' + secret, {
      ...payload,
      fixture: { ...payload.fixture, id: 9 },
    }),
    /Invalid/,
  );
  assert.deepEqual(await controller.push('Bearer ' + secret, payload), {
    accepted: true,
  });
  assert.deepEqual(order, ['push', 'persist']);
});
