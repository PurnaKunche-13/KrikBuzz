import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureAnswer, answerMatch, localAnswer } from './analyst';
import type { Score } from '@krikbuzz/contracts';
const score = {
  status: 'LIVE',
  batting: 'Team A',
  runs: 52,
  wickets: 2,
  legalBalls: 36,
  target: 80,
} as Score;
test('fixture times use IST and absent fixtures stay unknown', () => {
  assert.match(
    fixtureAnswer({
      teamA: 'A',
      teamB: 'B',
      name: 'Cup',
      startsAt: new Date('2026-01-01T00:00:00Z'),
    }).answer,
    /5:30.*IST/i,
  );
  assert.match(fixtureAnswer(undefined).answer, /No upcoming/);
});
test('summary uses available totals and avoids inventing a score', () => {
  assert.match(localAnswer(score, 'summary'), /52\/2.*28 more/);
  assert.doesNotMatch(localAnswer({ ...score, scoreAvailable: false }, 'summary'), /52/);
});
test('AI provider success and recovery for rate limits, empty bodies and network failure', async () => {
  const prev = process.env.AI_API_KEY;
  process.env.AI_API_KEY = 'test-only';
  try {
    const answer = async (send: typeof fetch) =>
      answerMatch(score, 'Who is batting?', {}, send);
    assert.equal(
      (
        await answer(async () =>
          Response.json({ choices: [{ message: { content: 'Team A' } }] }),
        )
      ).answer,
      'Team A',
    );
    for (const send of [
      async () => new Response('', { status: 429 }),
      async () => new Response(''),
      async () => {
        throw Error('timeout');
      },
    ]) {
      const result = await answer(send);
      assert.match(result.source, /Scorecard summary/);
      assert.match(result.answer, /52\/2/);
    }
  } finally {
    if (prev === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = prev;
  }
});
