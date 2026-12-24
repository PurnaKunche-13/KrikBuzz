import test from 'node:test';
import assert from 'node:assert/strict';
import { detailedScorecard } from './scorecard';
// Synthetic test input only; never served as match data.
const fixture = {
  localteam_id: 1,
  visitorteam_id: 2,
  runs: [
    { team_id: 1, inning: 1, score: 4, wickets: 1, overs: 0.3 },
    { team_id: 2, inning: 'S2', score: 6, wickets: 0, overs: 0.1 },
  ],
  lineup: [
    { id: 11, fullname: 'A' },
    { id: 22, fullname: 'B' },
  ],
  batting: [
    {
      player_id: 11,
      team_id: 1,
      scoreboard: 'S1',
      score: 4,
      ball: 3,
      four_x: 1,
      six_x: 0,
      fow_score: 4,
      fow_balls: 0.3,
    },
    {
      player_id: 22,
      team_id: 2,
      scoreboard: 'S2',
      score: 6,
      ball: 1,
      four_x: 0,
      six_x: 1,
    },
  ],
  bowling: [
    {
      player_id: 22,
      team_id: 2,
      scoreboard: 'S1',
      overs: 0.3,
      runs: 4,
      wickets: 1,
      medians: 0,
    },
    { player_id: 11, team_id: 1, scoreboard: 'S2', overs: 0.1, runs: 6, wickets: 0 },
  ],
  scoreboards: [
    { type: 'extra', team_id: 1, scoreboard: 'S1', total: 0 },
    { type: 'extra', team_id: 2, scoreboard: 'S2', total: 0 },
  ],
  balls: [
    {
      id: 1,
      ball: 0.1,
      scoreboard: 'S1',
      batsman_id: 11,
      bowler_id: 22,
      score: { name: 'No Run', runs: 0 },
    },
    {
      id: 2,
      ball: 0.2,
      scoreboard: 'S1',
      batsman_id: 11,
      bowler_id: 22,
      score: { name: 'Four', runs: 4 },
    },
    {
      id: 3,
      ball: 0.3,
      scoreboard: 'S1',
      batsman_id: 11,
      bowler_id: 22,
      score: { name: 'Clean Bowled', runs: 0, is_wicket: true },
    },
    {
      id: 4,
      ball: 0.1,
      scoreboard: 'S2',
      batsman_id: 22,
      bowler_id: 11,
      score: { name: 'Six', runs: 6 },
    },
  ],
};
test('isolates batting and bowling by innings and computes dot counts', () => {
  const [a, b] = detailedScorecard(fixture, 'Home', 'Away');
  assert.equal(a.team, 'Home');
  assert.equal(a.fours, 1);
  assert.equal(a.dots, 2);
  assert.equal(a.bowlers[0].wickets, 1);
  assert.equal(a.batters[0].dots, 2);
  assert.equal(b.sixes, 1);
  assert.equal(b.dots, 0);
  assert.equal(b.batters[0].name, 'B');
});
test('partial delivery records withhold dot totals but keep player boundaries', () => {
  const [a] = detailedScorecard(
    { ...fixture, balls: fixture.balls.slice(0, 1) },
    'Home',
    'Away',
  );
  assert.equal(a.ballCoverage, 'partial');
  assert.equal(a.dots, null);
  assert.equal(a.fours, 1);
  assert.equal(a.batters[0].runs, 4);
});
test('missing fields remain unavailable rather than fabricated zero', () => {
  const [a] = detailedScorecard(
    { ...fixture, batting: [], bowling: [], scoreboards: [], balls: [] },
    'Home',
    'Away',
  );
  assert.equal(a.fours, null);
  assert.equal(a.extras, null);
  assert.equal(a.batters.length, 0);
});
