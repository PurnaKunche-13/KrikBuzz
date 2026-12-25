// Run only against a disposable demo stack and a fresh Google-authenticated fan account.
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { randomUUID } from 'node:crypto';
const base = process.env.API_URL || 'http://localhost:4000';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function req(path, method = 'GET', body, token, expected = 200) {
  const r = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const value = await r.json();
  assert.equal(r.status, expected, JSON.stringify(value));
  return value;
}
await req('/health');
const matches = await req('/matches');
assert(matches.length >= 2);
const token = process.env.SMOKE_FAN_TOKEN;
assert(token, 'Set SMOKE_FAN_TOKEN to a fresh test fan Supabase access token');
const user = await req('/auth/me', 'GET', undefined, token);
assert.equal(user.role, 'FAN');
assert.equal(user.points, 0, 'Use a fresh test fan');
await req('/admin/overview', 'GET', undefined, token, 403);
await req(
  '/predictions',
  'POST',
  { matchId: matches[0].id, sequence: 1, outcome: 'DOT' },
  '',
  401,
);
const id = matches[0].id;
const socket = io(base, { transports: ['websocket'], timeout: 5000 });
try {
  const eventPromise = new Promise((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error('No WebSocket event within 12 seconds')),
      12000,
    );
    socket.on('ball', (e) => {
      if (e.matchId === id) {
        clearTimeout(t);
        resolve(e);
      }
    });
    socket.on('connect', () => socket.emit('watch', { matchId: id }));
  });
  const ev = await eventPromise;
  assert(ev.sequence > 0);
  const previous = ev.sequence;
  socket.disconnect();
  await wait(6500);
  const recovered = await req('/matches/' + id + '/events?after=' + previous);
  assert(recovered.length >= 2);
  recovered.forEach((e, i) => assert.equal(e.sequence, previous + i + 1));
  let prediction;
  for (let i = 0; i < 10 && !prediction; i++) {
    const m = await req('/matches/' + id);
    if (new Date(m.nextBallAt).getTime() - Date.now() < 700) {
      await wait(1000);
      continue;
    }
    const body = { matchId: id, sequence: m.score.sequence + 1, outcome: 'DOT' };
    const r = await fetch(base + '/predictions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (r.status === 201) {
      prediction = await r.json();
      await req('/predictions', 'POST', body, token, 409);
    } else if (r.status !== 409) throw new Error(await r.text());
  }
  assert(prediction, 'Could not enter prediction window');
  await wait(4000);
  const history = await req('/predictions', 'GET', undefined, token);
  const scored = history.find((p) => p.id === prediction.id);
  assert(scored && [-3, -2, -1, 0, 10, 20, 30, 40, 50, 60].includes(scored.points));
  const ledger = await req('/rewards/ledger', 'GET', undefined, token);
  assert.equal(
    ledger.length,
    0,
    'Demo predictions never credit the practice redemption ledger',
  );
  const me = await req('/auth/me', 'GET', undefined, token);
  assert.equal(me.points, scored.points);
  const rewards = await req('/rewards');
  const practice = await req('/predictions/wallet', 'GET', undefined, token);
  assert.equal(practice.available, 0);
  const expensive = rewards.find((r) => r.cost > practice.available && r.stock > 0);
  if (expensive)
    await req(
      '/rewards/redeem',
      'POST',
      {
        rewardId: expensive.id,
        requestId: randomUUID(),
        expectedCost: expensive.cost,
        delivery: {
          recipientName: 'Test Fan',
          mobile: '+91 90000 00000',
          addressLine1: '12 Example Street',
          city: 'Example City',
          state: 'Andhra Pradesh',
          postalCode: '534001',
          country: 'India',
        },
      },
      token,
      400,
    );
  console.log(
    'Smoke checks passed: health, auth, RBAC, WebSocket, replay, prediction uniqueness, scoring, ledger and insufficient points.',
  );
} finally {
  socket.close();
}
