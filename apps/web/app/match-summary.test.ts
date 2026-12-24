import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getTeamSummaries } from './match-summary';
import type { MatchView } from '@krikbuzz/contracts';
const match: MatchView = {
  id: 'sm-example',
  name: 'Example series',
  teamA: 'Example A',
  teamB: 'Example B',
  paused: false,
  source: 'sportmonks',
  nextBallAt: '',
  score: {
    matchId: 'sm-example',
    sequence: 0,
    game: 1,
    innings: 2,
    runs: 124,
    wickets: 4,
    legalBalls: 91,
    extras: 1,
    target: 151,
    status: 'LIVE',
    batting: 'Example B',
    bowling: 'Example A',
    scoreAvailable: true,
    source: 'sportmonks',
    lineage: [
      { team: 'Example A', innings: 1, runs: 150, wickets: 6, overs: '20' },
      { team: 'Example B', innings: 2, runs: 124, wickets: 4, overs: '15.1' },
    ],
  },
};
test('both real teams have their own runs, wickets and overs', () => {
  const [a, b] = getTeamSummaries(match);
  assert.deepEqual(a.scores, [{ innings: 1, score: '150/6', overs: '20' }]);
  assert.deepEqual(b.scores, [{ innings: 2, score: '124/4', overs: '15.1' }]);
  assert.equal(b.batting, true);
  assert.equal(a.batting, false);
});
test('absent opponent score is not synthesized', () => {
  const m = {
    ...match,
    score: {
      ...match.score,
      innings: 1,
      batting: match.teamA,
      lineage: undefined,
      scoreAvailable: false,
    },
  };
  assert.deepEqual(
    getTeamSummaries(m).map((t) => t.scores),
    [[], []],
  );
});
test('multiple innings are preserved in cricket order', () => {
  const m = {
    ...match,
    score: {
      ...match.score,
      lineage: [
        { team: match.teamA, innings: 3, runs: 101, wickets: 3, overs: '30' },
        ...match.score.lineage!,
      ],
    },
  };
  assert.deepEqual(
    getTeamSummaries(m)[0].scores.map((s) => s.innings),
    [1, 3],
  );
});
test('known bowling team is labelled without manufacturing a score', () => {
  const m = {
    ...match,
    score: {
      ...match.score,
      innings: 1,
      batting: match.teamA,
      bowling: match.teamB,
      lineage: [{ team: match.teamA, innings: 1, runs: 15, wickets: 0, overs: '1' }],
    },
  };
  const [a, b] = getTeamSummaries(m);
  assert.equal(a.batting, true);
  assert.equal(b.bowling, true);
  assert.deepEqual(b.scores, []);
});
test('roles are not displayed as active during breaks or unknown play', () => {
  const stopped = {
    ...match,
    score: { ...match.score, providerStatus: 'Innings Break' },
  };
  assert.ok(getTeamSummaries(stopped).every((t) => !t.batting && !t.bowling));
  const unknown = {
    ...match,
    score: {
      ...match.score,
      batting: '',
      bowling: '',
      lineage: [],
      scoreAvailable: false,
    },
  };
  assert.ok(getTeamSummaries(unknown).every((t) => !t.batting && !t.bowling));
});
test('the latest headline replaces a stale current-innings lineage row', () => {
  const m = { ...match, score: { ...match.score, runs: 125, legalBalls: 92 } };
  const [, b] = getTeamSummaries(m);
  assert.deepEqual(b.scores, [{ innings: 2, score: '125/4', overs: '15.2' }]);
});
