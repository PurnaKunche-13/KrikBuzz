// Read-only health and delivery checks for the single-service deployment.
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';
const origin = new URL(process.argv[2] || '').origin;
async function read(path, status = 200) {
  const r = await fetch(origin + path, {
    redirect: 'error',
    signal: AbortSignal.timeout(90000),
  });
  assert.equal(r.status, status, path + ' returned ' + r.status);
  return path.startsWith('/api/') ? r.json() : r.text();
}
for (const route of ['/', '/admin', '/auth/callback']) {
  const html = await read(route);
  assert.ok(
    html.includes('data-api="/api"'),
    route + ' is not running in single-site mode',
  );
}
assert.equal((await read('/api/health')).status, 'ok');
const status = await read('/api/cricket-data/status');
console.log('Feed', status.health, status.lastSuccess, status.message || '');
assert.equal(status.mode, 'real');
assert.equal(status.health, 'connected', 'Check cricket token, quota or worker');
assert.ok(Date.now() - Date.parse(status.lastSuccess) < 60000, 'Stale feed');
assert.ok(!status.persistenceError, status.persistenceError);
const rows = await read('/api/matches?compact=1');
const m = rows.find((x) => x.score.status === 'LIVE') ?? rows[0];
assert.ok(m, 'Waiting for initial fixture import. Check feed status and retry.');
for (const path of [
  '/matches/' + m.id,
  '/matches/' + m.id + '/events?tail=1',
  '/leaderboard',
  '/rewards',
  '/platform/update',
  '/community/quiz',
  '/community/items?kind=post',
  '/ai-commentary/' + m.id,
])
  await read('/api' + path);
for (const path of [
  '/admin/overview',
  '/community/profile',
  '/notifications',
  '/predictions',
  '/auth/me',
])
  await read('/api' + path, 401);
for (let i = 0; i < 2; i++) {
  const socket = io(origin, {
    transports: ['websocket', 'polling'],
    tryAllTransports: true,
    timeout: 5000,
    extraHeaders: { Origin: origin },
    reconnection: false,
    forceNew: true,
  });
  try {
    const ack = await socket.timeout(20000).emitWithAck('watch', { matchId: m.id });
    assert.equal(ack.ok, true, 'Socket subscription failed');
    console.log('Socket transport:', socket.io.engine.transport.name);
    if (ack.snapshot) assert.equal(ack.snapshot.matchId, m.id);
  } finally {
    socket.close();
  }
}
console.log(
  'Pages, public API, guarded routes, subscription and rejoin passed. No authenticated writes performed.',
);
