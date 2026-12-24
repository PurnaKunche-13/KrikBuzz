import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeFast, mergePersisted } from './live-score-state';
import type { MatchView, FastScoreSnapshot } from '@krikbuzz/contracts';
const m = (runs: number, receivedAt: number, sequence: number): MatchView => ({
  id: 'sm-1',
  name: 'Example',
  source: 'sportmonks',
  teamA: 'A',
  teamB: 'B',
  paused: false,
  nextBallAt: '',
  score: {
    matchId: 'sm-1',
    game: 1,
    innings: 1,
    runs,
    wickets: 0,
    legalBalls: 6,
    extras: 0,
    target: null,
    status: 'LIVE',
    batting: 'A',
    bowling: 'B',
    source: 'sportmonks',
    sourceReceivedAt: receivedAt,
    sequence,
  },
});
const p = (runs: number, receivedAt: number): FastScoreSnapshot => ({
  matchId: 'sm-1',
  receivedAt,
  match: m(runs, receivedAt, 0),
});
test('fast snapshots cannot rewind the durable event sequence or newer score', () => {
  const a = mergeFast(m(10, 100, 7), p(11, 101))!;
  assert.equal(a.score.runs, 11);
  assert.equal(a.score.sequence, 7);
  const b = mergePersisted(a, m(10, 100, 8));
  assert.equal(b.score.runs, 11);
  assert.equal(b.score.sequence, 8);
  assert.equal(mergeFast(b, p(9, 99)), b);
});
test('a newer provider correction can lower runs, and persisted details catch up', () => {
  const a = mergeFast(m(11, 101, 8), p(10, 102))!;
  assert.equal(a.score.runs, 10);
  const b = mergePersisted(a, m(10, 102, 9));
  assert.equal(b.score.sequence, 9);
});
test('push revisions resolve clock ties, reject stale packets and allow corrections', () => {
  const first = m(42, 1234, 7);
  first.score.feedRevision = 8;
  const correction = p(41, 1234);
  correction.match.score.feedRevision = 9;
  const next = mergeFast(first, correction)!;
  assert.equal(next.score.runs, 41);
  assert.equal(next.score.sequence, 7);
  const late = p(42, 1235);
  late.match.score.feedRevision = 8;
  assert.equal(mergeFast(next, late), next);
  assert.equal(mergePersisted(next, late.match).score.runs, 41);
});
test('new summary cannot label the last ball with an older commentary', () => {
  const old = m(10, 100, 2);
  old.score.commentary = 'Old ball';
  old.score.recentChips = ['1'];
  const next = mergeFast(old, p(14, 101))!;
  assert.equal(next.score.commentary, undefined);
  assert.equal(next.score.recentChips, undefined);
});
