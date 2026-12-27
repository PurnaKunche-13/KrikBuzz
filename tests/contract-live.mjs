// Run against the deployed single-service URL. Does not create accounts or predictions.
import WebSocket from 'ws';
import assert from 'node:assert/strict';
const origin = new URL(process.argv[2]).origin,
  base = origin.replace(/^http/, 'ws');
const req = async (path) => {
  const r = await fetch(origin + path, { signal: AbortSignal.timeout(90000) });
  assert.equal(r.status, 200, path);
  return r.json();
};
assert.equal((await req('/api/health')).status, 'ok');
const matches = await req('/api/matches');
const demo = (Array.isArray(matches) ? matches : matches.matches).find(
  (m) => m.id === 'demo',
);
assert.ok(demo, 'Missing demo match');
const since = demo.sequence ?? demo.score.sequence;
let sockets = [];
function connect(cursor) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base + '/ws?matchId=demo&since=' + cursor),
      received = new Map();
    sockets.push(ws);
    ws.on('message', (data) => {
      const p = JSON.parse(data);
      if (p.type === 'ball') received.set(p.seq, { p, at: Date.now() });
    });
    ws.on('error', reject);
    ws.on('open', () => resolve({ ws, received }));
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function wait(fn, ms = 30000) {
  const deadline = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > deadline) throw Error('Timed out');
    await sleep(20);
  }
}
try {
  const peers = await Promise.all(Array.from({ length: 50 }, () => connect(since)));
  await wait(() => peers.every((p) => p.received.size >= 4));
  const seqs = [...peers[0].received.keys()].slice(-3);
  let maxSpread = 0,
    maxAge = 0;
  for (const seq of seqs) {
    await wait(() => peers.every((p) => p.received.has(seq)));
    const arr = peers.map((p) => p.received.get(seq));
    maxSpread = Math.max(
      maxSpread,
      Math.max(...arr.map((x) => x.at)) - Math.min(...arr.map((x) => x.at)),
    );
    for (const e of arr) {
      assert.equal(e.p.seq, seq);
      if (e.p.createdAt) maxAge = Math.max(maxAge, e.at - Date.parse(e.p.createdAt));
    }
  }
  const dropped = peers[0],
    cursor = Math.max(...dropped.received.keys());
  dropped.ws.close();
  await wait(() => peers[1].received.has(cursor + 2));
  const rejoin = await connect(cursor);
  await wait(() => rejoin.received.has(cursor + 2));
  const ids = [...rejoin.received.keys()];
  assert.equal(ids[0], cursor + 1);
  for (let i = 1; i < ids.length; i++) assert.equal(ids[i], ids[i - 1] + 1);
  const rest = await req('/api/matches/demo/balls?since=' + cursor);
  assert.ok(rest.balls.length >= 2);
  assert.ok(maxSpread < 1000, 'Fan-out spread exceeded 1 second');
  console.log(
    '50-client fan-out max first-to-last spread: ' +
      maxSpread +
      'ms; apparent persisted-to-client age ' +
      maxAge +
      'ms (clock-dependent). Ordered reconnect and REST replay passed.',
  );
} finally {
  for (const s of sockets) s.terminate();
}
