import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketFor, bucketPoints, nextOver, wireBall } from './contract-rules';
import { initialScore, advance } from './engine';
import { groundedAnswer, ballLines, moderateMatchChat } from './contract-ai';
import {
  hashEmailPassword,
  checkEmailPassword,
  issueEmailToken,
  emailSubject,
} from './email-auth';
test('contract over buckets and adjacent points, no negative or wallet credits', () => {
  assert.deepEqual([0, 5, 6, 10, 11, 40].map(bucketFor), [
    '0-5',
    '0-5',
    '6-10',
    '6-10',
    '11+',
    '11+',
  ]);
  assert.deepEqual(
    ['0-5', '6-10', '11+'].map((b) => bucketPoints(b, '0-5')),
    [10, 3, 0],
  );
  assert.deepEqual(
    ['0-5', '6-10', '11+'].map((b) => bucketPoints(b, '6-10')),
    [3, 10, 3],
  );
});
test('extra closes current market without advancing legal balls; next over and game reopen correctly', () => {
  let s = initialScore('demo', 'A', 'B');
  assert.equal(nextOver(s).open, true);
  s = advance(s, 'WIDE', 'A', 'B');
  assert.equal(s.legalBalls, 0);
  assert.equal(nextOver(s).open, false);
  for (let i = 0; i < 6; i++) s = advance(s, 'DOT', 'A', 'B');
  assert.deepEqual(nextOver(s), { game: 1, innings: 1, over: 2, open: true });
  const p = wireBall({ sequence: s.sequence, score: s });
  assert.equal(p.type, 'ball');
  assert.equal(p.seq, 7);
  assert.equal(p.overs, '1.0');
});
test('grounded answers and limited commentary', async () => {
  const s = advance(initialScore('demo', 'A', 'B'), 'FOUR', 'A', 'B');
  assert.match(
    (await groundedAnswer(s, 'who is the top scorer?')).answer,
    /A Player 1.*4 runs/,
  );
  assert.match(
    (await groundedAnswer(s, 'who won the last World Cup?')).answer,
    /cannot answer/,
  );
  assert.match(ballLines(s, 'FOUR')[1], /4\/0/);
  await assert.rejects(
    () => moderateMatchChat('kill yourself'),
    (e: any) => e.getStatus() === 422,
  );
});
test('email hashes and signed expiry token reject tampering', async () => {
  process.env.AUTH_JWT_SECRET = 'test-secret-only-not-deployed-1234567890';
  const h = await hashEmailPassword('secretpassword');
  assert.ok(await checkEmailPassword('secretpassword', h));
  assert.equal(await checkEmailPassword('wrong', h), false);
  const token = issueEmailToken('u1');
  assert.equal(emailSubject(token), 'u1');
  assert.throws(() => emailSubject(token + 'x'));
  delete process.env.AUTH_JWT_SECRET;
});
test('model output must be one of allowed choices; AI moderation blocks on classifier decision', async (t) => {
  const old = process.env.AI_API_KEY;
  process.env.AI_API_KEY = 'test-only';
  const { aiChoice } = await import('./contract-ai');
  t.after(() => {
    if (old === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = old;
  });
  let result = 'invented 999 runs';
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: result } }] }), {
        status: 200,
      }),
  );
  assert.equal(await aiChoice('pick', { question: 'score' }, ['score', 'unknown']), null);
  result = 'BLOCK';
  await assert.rejects(
    () => moderateMatchChat('A disguised insult'),
    (e: any) => e.getStatus() === 422,
  );
  result = 'invalid';
  await assert.rejects(
    () => moderateMatchChat('Test message'),
    (e: any) => e.getStatus() === 503,
  );
});
