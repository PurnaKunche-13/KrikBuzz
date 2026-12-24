import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  prefixKey,
  practiceResult,
  validDeliveries,
  practiceActive,
  type ObservedDelivery,
} from './practice-rules';
import type { Score } from '@krikbuzz/contracts';
const row = (
  id: string,
  outcome: ObservedDelivery['outcome'] = 'DOT',
  legal = true,
): ObservedDelivery => ({ id, outcome, legal });
const start = [row('1'), row('2'), row('3')];
const pick = {
  anchorKey: prefixKey(start.map((r) => r.id)),
  anchorCount: 3,
  outcome: 'FOUR',
};
test('waits for the third delivery, including illegal deliveries', () => {
  const two = [...start, row('4', 'WIDE', false), row('5', 'NO_BALL', false)];
  assert.equal(practiceResult(pick, two), null);
  const actual = practiceResult(pick, [...two, row('6', 'FOUR')]);
  assert.deepEqual(actual, {
    status: 'CORRECT',
    actual: 'FOUR',
    points: 30,
    targetBallId: '6',
  });
  assert.equal(
    practiceResult({ ...pick, outcome: 'SIX' }, [...two, row('6', 'FOUR')])?.points,
    -3,
  );
});
test('changed prefix or unknown result is void; short snapshots wait', () => {
  assert.equal(practiceResult(pick, [row('1')]), null);
  assert.equal(
    practiceResult(pick, [row('a'), ...start, row('4'), row('5')])?.status,
    'VOID',
  );
  assert.equal(
    practiceResult(pick, [...start, row('4'), row('5'), row('6', 'UNKNOWN')])?.status,
    'VOID',
  );
});
test('rejects duplicate and missing legal delivery records', () => {
  assert.equal(validDeliveries([...start, row('3')], 4), false);
  assert.equal(validDeliveries(start, 4), false);
  assert.equal(validDeliveries([...start, row('4', 'WIDE', false)], 3), true);
});
test('entries only during active play', () => {
  const s = {
    status: 'LIVE',
    providerStatus: '1st Innings',
    wickets: 1,
    scoreAvailable: true,
  } as Score;
  assert.equal(practiceActive(s), true);
  assert.equal(practiceActive({ ...s, providerStatus: 'Interrupted' }), false);
  assert.equal(practiceActive({ ...s, status: 'COMPLETE' }), false);
  assert.equal(practiceActive({ ...s, wickets: 10 }), false);
});
