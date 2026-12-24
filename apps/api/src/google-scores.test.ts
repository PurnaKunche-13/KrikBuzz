import assert from 'node:assert/strict';
import { test } from 'node:test';
import { googleGameMap, parseGoogleGame } from './google-scores';
const fixture = {
  game_results: {
    info: {
      kgmid: '/g/test_1',
      start_time: '2026-12-22T12:00:00Z',
      status_original: 'Live',
      teams: [
        { name: 'Example A', score_per_innings: [{ score_original: '65/3 (8.1)' }] },
        { name: 'Example B' },
      ],
    },
  },
};
test('Google mapping accepts only explicit provider IDs', () => {
  assert.deepEqual(
    [...googleGameMap('sm-123=/g/test_1,invalid=/g/no,sm-5=https://bad')],
    [['sm-123', '/g/test_1']],
  );
});
test('Google score preserves supplied innings string and rejects mismatch', () => {
  const start = new Date('2026-12-22T12:00:00Z'),
    p = parseGoogleGame(fixture, '/g/test_1', start, 123);
  assert.deepEqual(p?.teams, [
    { name: 'Example A', scores: ['65/3 (8.1)'] },
    { name: 'Example B', scores: [] },
  ]);
  assert.equal(parseGoogleGame(fixture, '/g/other', start, 123), null);
  assert.equal(
    parseGoogleGame(fixture, '/g/test_1', new Date('2026-12-24T12:00:00Z'), 123),
    null,
  );
});
