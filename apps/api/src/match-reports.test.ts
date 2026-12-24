import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReports, classifyDelivery } from './match-reports';
import { detailedScorecard } from './scorecard';
const event = (id: number, ball: number, score: any) => ({
  id,
  ball,
  score,
  batsman_id: 11,
  bowler_id: 22,
  non_striker_id: 12,
  scoreboard: 'S1',
});
const deliveries = [
  event(1, 0.1, { name: 'No Run', runs: 0 }),
  event(2, 0.2, { name: '1 Wide', runs: 0, ball: false }),
  event(3, 0.2, { name: 'Four', runs: 4, four: true }),
  event(4, 0.3, { name: '1 Bye', runs: 0, bye: 1, ball: true }),
  event(5, 0.4, { name: 'Six', runs: 6, six: true }),
  event(6, 0.5, { name: 'Clean Bowled', runs: 0, is_wicket: true }),
  event(7, 0.6, { name: 'No Run', runs: 0 }),
];
test('bye is not a dot; wide is not a legal delivery', () => {
  assert.equal(classifyDelivery(deliveries[3]).teamRuns, 1);
  assert.equal(classifyDelivery(deliveries[3]).dot, false);
  assert.equal(classifyDelivery(deliveries[1]).legal, false);
});
test('groups an over and reconciles official totals; tracks all seven deliveries', () => {
  const d = buildReports(
    deliveries,
    { score: 12, wickets: 1, overs: 1, pp1: '1-1' },
    (p) => String(p.player_id),
  );
  assert.equal(d.reportCoverage, 'reconciled');
  const o = d.overReports[0];
  assert.equal(o.over, 1);
  assert.equal(o.deliveries.length, 7);
  assert.equal(o.runs, 12);
  assert.equal(o.wickets, 1);
  assert.equal(o.score, 12);
  assert.equal(o.dots, 3);
  assert.equal(o.sixes, 1);
  assert.equal(d.powerplays[0].runs, 12);
});
test('incomplete delivery feed does not fabricate running score', () => {
  const d = buildReports(deliveries.slice(1), { score: 12, wickets: 1, overs: 1 }, (p) =>
    String(p.player_id),
  );
  assert.equal(d.reportCoverage, 'partial');
  assert.equal(d.overReports[0].score, null);
  assert.equal(d.overReports[0].runs, null);
});
test('extras components support official fours and sixes without ball feed', () => {
  const [d] = detailedScorecard(
    {
      localteam_id: 1,
      visitorteam_id: 2,
      runs: [{ team_id: 1, inning: 1, score: 12, wickets: 0, overs: 1 }],
      batting: [
        {
          team_id: 1,
          scoreboard: 'S1',
          player_id: 11,
          score: 10,
          ball: 6,
          four_x: 1,
          six_x: 1,
        },
      ],
      scoreboards: [
        {
          team_id: 1,
          scoreboard: 'S1',
          type: 'extra',
          wide: 1,
          bye: 1,
          leg_bye: 0,
          noball_runs: 0,
          penalty: 0,
        },
      ],
    },
    'Home',
    'Away',
  );
  assert.equal(d.extras, 2);
  assert.equal(d.fours, 1);
  assert.equal(d.sixes, 1);
  assert.equal(d.boundarySource, 'official');
});
