// Creates real test users, predictions and chat messages. Run on evaluation/staging only.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const origin = new URL(process.argv[2]).origin;
if (process.env.KB_ALLOW_TEST_WRITES !== 'yes')
  throw Error('Set KB_ALLOW_TEST_WRITES=yes on isolated evaluation/staging only');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(path, body, token) {
  const r = await fetch(origin + '/api' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  return { status: r.status, data: await r.json() };
}
async function ok(path, body, token) {
  const r = await call(path, body, token);
  assert.ok(r.status >= 200 && r.status < 300, JSON.stringify(r));
  return r.data;
}
assert.equal((await ok('/health')).status, 'ok');
const email = 'evaluator-' + randomUUID() + '@example.test',
  password = 'test-' + randomUUID(),
  name = 'Evaluator staging fan';
const fan = await ok('/auth/signup', { email, password, name });
assert.ok(fan.token);
assert.equal(fan.user.role, 'FAN');
assert.equal((await call('/auth/signup', { email, password, name })).status, 409);
assert.equal((await call('/auth/login', { email, password: 'wrong' })).status, 401);
const session = await ok('/auth/login', { email, password });
assert.equal((await call('/matches/demo/simulate', {}, session.token)).status, 403);
assert.equal((await call('/matches/demo/simulate', {})).status, 401);
assert.ok((await ok('/matches')).some((x) => x.id === 'demo'));
let selected;
for (let i = 0; i < 60 && !selected; i++) {
  const { market } = await ok('/matches/demo/predictions', undefined, session.token);
  if (market.open) {
    const request = { innings: market.innings, over: market.over, bucket: '6-10' };
    const res = await Promise.all(
      Array.from({ length: 3 }, () =>
        call('/matches/demo/predictions', request, session.token),
      ),
    );
    if (res.some((x) => x.status === 201)) {
      assert.equal(res.filter((x) => x.status === 201).length, 1);
      assert.equal(res.filter((x) => x.status === 409).length, 2);
      selected = res.find((x) => x.status === 201).data;
    }
  }
  if (!selected) await pause(800);
}
assert.ok(selected, 'No eligible over found');
let settled;
for (let i = 0; i < 120 && !settled; i++) {
  const { predictions } = await ok('/matches/demo/predictions', undefined, session.token);
  settled = predictions.find((x) => x.id === selected.id && x.points !== null);
  if (!settled) await pause(1000);
}
assert.ok(settled, 'Over did not settle');
assert.ok([0, 3, 10].includes(settled.points));
assert.ok((await ok('/matches/demo/leaderboard')).some((x) => x.userId === fan.user.id));
assert.equal(
  (await call('/matches/demo/chat', { text: 'kill yourself' }, session.token)).status,
  422,
);
const normal = await call(
  '/matches/demo/chat',
  { text: 'Great game, teams!' },
  session.token,
);
assert.ok([201, 503].includes(normal.status));
console.log(
  'Moderation normal chat:',
  normal.status === 201 ? 'provider accepted' : 'provider unavailable, safely rejected',
);
const answer = await ok('/matches/demo/ask', { question: 'What is the current score?' });
assert.ok(answer.answer);
const balls = await ok(
  '/matches/demo/balls?since=' +
    Math.max(0, (await ok('/matches')).find((x) => x.id === 'demo').score.sequence - 10),
);
assert.ok(balls.balls.every((b, i) => i === 0 || b.seq === balls.balls[i - 1].seq + 1));
console.log(
  'Real HTTP/database staging contract passed. Settled prediction:',
  settled.actual,
  settled.points,
);
