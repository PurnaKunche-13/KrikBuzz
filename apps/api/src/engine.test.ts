import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  advance,
  initialScore,
  overs,
  predictionPoints,
  MAX_BALLS,
  drawOutcome,
} from './engine';
import { passwordHash, verifyPassword } from './security';
test('extras do not count as legal balls', () => {
  let s = initialScore('a', 'A', 'B');
  s = advance(s, 'WIDE', 'A', 'B');
  assert.equal(s.runs, 1);
  assert.equal(s.extras, 1);
  assert.equal(s.legalBalls, 0);
  assert.equal(s.sequence, 1);
  s = advance(s, 'FOUR', 'A', 'B');
  assert.equal(s.runs, 5);
  assert.equal(overs(s.legalBalls), '0.1');
});
test('chase, completion, rollover preserve sequence', () => {
  let s = initialScore('a', 'A', 'B');
  for (let i = 0; i < MAX_BALLS; i++) s = advance(s, 'DOT', 'A', 'B');
  s = advance(s, 'ONE', 'A', 'B');
  assert.equal(s.innings, 2);
  assert.equal(s.target, 1);
  assert.equal(s.status, 'COMPLETE');
  s = advance(s, 'SIX', 'A', 'B');
  assert.equal(s.game, 2);
  assert.equal(s.sequence, MAX_BALLS + 2);
  assert.equal(s.runs, 6);
});
test('wickets and points', () => {
  const s = advance(initialScore('a', 'A', 'B'), 'WICKET', 'A', 'B');
  assert.equal(s.wickets, 1);
  assert.equal(s.legalBalls, 1);
  assert.equal(predictionPoints('DOT', 'DOT'), 10);
  assert.equal(predictionPoints('DOT', 'SIX'), 0);
});
test('random boundary and salted passwords', () => {
  assert.equal(
    drawOutcome(() => 0),
    'DOT',
  );
  assert.equal(
    drawOutcome(() => 0.9999),
    'NO_BALL',
  );
  const h = passwordHash('password123');
  assert(verifyPassword('password123', h));
  assert(!verifyPassword('wrong', h));
  assert.notEqual(h, passwordHash('password123'));
});

test('v15 rewards and no loss', () => {
  for (const [o, n] of Object.entries({
    DOT: 10,
    ONE: 10,
    TWO: 20,
    THREE: 50,
    FOUR: 30,
    SIX: 40,
    WICKET: 50,
    WIDE: 30,
    NO_BALL: 60,
  })) {
    assert.equal(predictionPoints(o as any, o as any), n);
    assert.equal(predictionPoints(o as any, 'UNKNOWN'), 0);
  }
  assert.equal(predictionPoints('UNKNOWN', 'UNKNOWN'), 0);
});

test('serialized restart continues sequence and partial chase over counts extras', () => {
  let s = initialScore('demo', 'A', 'B');
  s = advance(s, 'ONE', 'A', 'B');
  for (let i = 1; i < MAX_BALLS; i++) s = advance(s, 'DOT', 'A', 'B');
  s = advance(JSON.parse(JSON.stringify(s)), 'NO_BALL', 'A', 'B');
  assert.equal(s.innings, 2);
  assert.equal(s.legalBalls, 0);
  assert.equal(s.runs, 1);
  s = advance(s, 'WIDE', 'A', 'B');
  assert.equal(s.status, 'COMPLETE');
  assert.equal(s.completedOver?.runs, 2);
  assert.equal(s.completedOver?.over, 1);
  assert.equal(s.sequence, MAX_BALLS + 2);
  s = advance(JSON.parse(JSON.stringify(s)), 'DOT', 'A', 'B');
  assert.equal(s.game, 2);
  assert.equal(s.sequence, MAX_BALLS + 3);
});

test('fictional T20 roster, bowling quota and free hit', () => {
  const a = 'Mumbai Mariners', b = 'Chennai Kingsmen';
  let s = initialScore('demo', a, b);
  assert.equal(s.batters?.[0].name, 'Arjun Sharma');
  for (let i = 0; i < 120; i++) s = advance(s, 'DOT', a, b);
  assert.equal(s.legalBalls, 120);
  assert.ok(s.bowlers?.every(x => x.balls <= 24));
  s = advance(s, 'ONE', a, b);
  assert.equal(s.status, 'COMPLETE');
  s = advance(s, 'NO_BALL', a, b);
  s = advance(s, 'WICKET', a, b);
  assert.equal(s.wickets, 0);
  s = advance(s, 'WICKET', a, b);
  assert.equal(s.fallOfWickets?.length, 1);
});
