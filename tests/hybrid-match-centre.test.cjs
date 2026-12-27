const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  initialScore,
  advance,
  demoPreview,
  upcomingOver,
  nextOver,
  MAX_BALLS,
  DEMO_TEAMS,
} = require('../packages/contracts/simulation');
const { isFreshLive, preferredMatch } = require('../packages/contracts/match-selection');

const [a, b] = DEMO_TEAMS;
const start = () => initialScore('demo', a, b);
const now = 1798370000000;
function real(id, status = 'LIVE', age = 1000, providerState = '1st Innings') {
  return {
    id,
    source: 'sportmonks',
    paused: false,
    providerState,
    lastSyncedAt: new Date(now - age).toISOString(),
    score: { status, scoreAvailable: true },
  };
}
test('verified real live takes priority; scheduled, completed and stale fixtures do not', () => {
  const demo = demoPreview().match;
  const scheduled = real('sm-1', 'LIVE', 0, 'NS');
  const completed = real('sm-2', 'COMPLETE');
  const stale = real('sm-3', 'LIVE', 95000);
  assert.equal(
    preferredMatch([scheduled, completed, stale, demo], 'sm-1', now).id,
    'demo',
  );
  const live = real('sm-4');
  assert.equal(preferredMatch([scheduled, demo, live], 'demo', now).id, live.id);
  assert.equal(preferredMatch([demo, live, real('sm-5')], 'sm-5', now).id, 'sm-5');
  assert.equal(isFreshLive({ ...live, paused: true }, now), false);
  assert.equal(
    isFreshLive({ ...live, score: { ...live.score, scoreAvailable: false } }, now),
    false,
  );
});
test('preview is deterministic, explicitly labelled, and includes real-shaped fictional data', () => {
  const p = demoPreview();
  assert.deepEqual(p, demoPreview());
  assert.equal(p.match.source, 'demo');
  assert.match(p.match.providerState, /preview/i);
  assert.equal(p.match.score.runs, 15);
  assert.equal(p.match.score.wickets, 1);
  assert.equal(p.match.score.legalBalls, 8);
  assert.equal(p.match.score.lineup.length, 22);
  assert.equal(p.match.score.inningsDetails[0].fours, 1);
  assert.equal(p.match.score.inningsDetails[0].sixes, 1);
  assert.equal(p.match.score.inningsDetails[0].dots, 3);
  assert.ok(p.match.score.lastBatter.includes(' '));
  assert.ok(p.match.score.lastBowler.includes(' '));
  assert.equal(p.events.at(-1).sequence, p.match.score.sequence);
});
test('next over can be booked during current over, including after illegal delivery', () => {
  const s = start();
  assert.deepEqual(upcomingOver(s), { game: 1, innings: 1, over: 1, open: true });
  const first = advance(s, 'WIDE', a, b);
  assert.equal(nextOver(first).open, false);
  assert.equal(upcomingOver(first).over, 2);
  let current = first;
  for (let i = 0; i < MAX_BALLS; i++) {
    current = advance(current, 'DOT', a, b);
    if (i === 5) assert.equal(upcomingOver(current).over, 2);
  }
  assert.deepEqual(upcomingOver(current), { game: 1, innings: 2, over: 1, open: true });
  current = advance(current, 'SIX', a, b);
  assert.equal(current.status, 'COMPLETE');
  assert.equal(upcomingOver(current).game, 2);
});
test('1,000 deliveries: event ordering, totals, innings and player tables reconcile', () => {
  let s = start();
  const outcomes = [
    'DOT',
    'ONE',
    'TWO',
    'THREE',
    'FOUR',
    'SIX',
    'WIDE',
    'WICKET',
    'NO_BALL',
  ];
  for (let i = 0; i < 1000; i++) {
    const before = s;
    s = advance(s, outcomes[i % outcomes.length], a, b);
    assert.equal(s.sequence, before.sequence + 1);
    assert.equal(s.batters.reduce((n, p) => n + p.runs, 0) + s.extras, s.runs);
    assert.equal(
      s.bowlers.reduce((n, p) => n + p.runs, 0),
      s.runs,
    );
    const d = s.inningsDetails.at(-1);
    assert.equal(
      d.overReports.reduce((n, o) => n + o.runs, 0),
      s.runs,
    );
    assert.equal(
      d.overReports.reduce((n, o) => n + o.legalBalls, 0),
      s.legalBalls,
    );
    assert.equal(
      d.overReports.reduce((n, o) => n + o.wickets, 0),
      s.wickets,
    );
    assert.equal(
      d.fours,
      s.batters.reduce((n, p) => n + p.fours, 0),
    );
    assert.equal(
      d.sixes,
      s.batters.reduce((n, p) => n + p.sixes, 0),
    );
    assert.equal(
      d.dots,
      d.overReports.reduce((n, o) => n + o.dots, 0),
    );
    if (s.innings === 2) assert.equal(s.inningsDetails.length, 2);
    if (s.game !== before.game) assert.equal(s.inningsDetails.length, 1);
  }
});
