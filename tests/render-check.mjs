// Read-only post-deploy checks. Supply public origins, never credentials.
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';
const [, , web, api] = process.argv;
for (const url of [web, api])
  assert.ok(
    url && url === new URL(url).origin,
    'Pass website and API origins without trailing slash',
  );
for (const path of ['/', '/admin', '/auth/callback']) {
  const response = await fetch(web + path, { signal: AbortSignal.timeout(12000) });
  assert.equal(response.status, 200, path);
  await response.body?.cancel();
}
async function read(path) {
  const r = await fetch(api + path, {
    headers: { Origin: web },
    signal: AbortSignal.timeout(12000),
  });
  assert.equal(r.status, 200, path);
  assert.equal(r.headers.get('access-control-allow-origin'), web, 'Check WEB_ORIGINS');
  return r.json();
}
assert.equal((await read('/health')).status, 'ok');
const status = await read('/cricket-data/status');
console.log(
  'Feed',
  status.health,
  'poll interval',
  status.pollMs,
  'last success',
  status.lastSuccess,
);
assert.equal(status.mode, 'real');
assert.equal(status.health, 'connected', 'Check feed credentials, quota and worker');
assert.ok(Date.now() - Date.parse(status.lastSuccess) < 60000, 'Stale feed');
assert.ok(!status.persistenceError, 'History write error');
const rows = await read('/matches?compact=1');
const m = rows.find((m) => m.score.status === 'LIVE') ?? rows[0];
assert.ok(m, 'No fixtures yet. Wait for initial schedule import.');
const socket = io(api, {
  extraHeaders: { Origin: web },
  transports: ['websocket'],
  reconnection: false,
  timeout: 8000,
});
try {
  await new Promise((resolve, reject) =>
    socket.once('connect', resolve).once('connect_error', reject),
  );
  const watch = await socket.timeout(5000).emitWithAck('watch', { matchId: m.id });
  assert.ok(watch.ok, 'Match subscription failed');
  console.log('Website, API, CORS, worker, fixture and socket checks passed for', m.id);
  console.log('This check does not measure live event latency or Google login.');
} finally {
  socket.disconnect();
}
