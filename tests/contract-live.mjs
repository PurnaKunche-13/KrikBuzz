// Real deployment test. Run only after deploying this release.
// node tests/contract-live.mjs http://localhost:8080 [http://localhost:4002]
// The optional second origin splits clients evenly across two independently running API gateways.
import WebSocket from 'ws';
import assert from 'node:assert/strict';
const origins = process.argv.slice(2).map((x) => new URL(x).origin);
if (!origins.length || origins.length > 2) throw Error('Provide one or two API origins');
const count = Number(process.env.LIVE_BALLS || 300);
assert.ok(Number.isSafeInteger(count) && count >= 1 && count <= 3600);
if (origins.some(o => !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(o)))
  assert.equal(process.env.AUTHORIZED_LOAD_TEST, 'yes', 'Obtain authorization before remote load testing');
const sockets = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const req = async (origin, path) => {
  const r = await fetch(origin + path, { signal: AbortSignal.timeout(30000) });
  assert.equal(r.status, 200, path);
  return r.json();
};
async function clock(origin) {
  const results = [];
  for (let i = 0; i < 9; i++) {
    const t0 = Date.now(),
      { serverTime } = await req(origin, '/api/clock'),
      t1 = Date.now();
    assert.ok(Number.isFinite(serverTime));
    results.push({ offset: serverTime - (t0 + t1) / 2, uncertainty: (t1 - t0) / 2 + 2 });
  }
  return results.sort((a, b) => a.uncertainty - b.uncertainty)[0];
}
const clocks = await Promise.all(origins.map(clock));
const demos = await Promise.all(
  origins.map(async (origin) => {
    assert.equal((await req(origin, '/api/health')).status, 'ok');
    const rows = await req(origin, '/api/matches');
    const demo = rows.find((x) => x.id === 'demo');
    assert.ok(demo, 'Missing demo match');
    return demo;
  }),
);
const since = Math.min(...demos.map((x) => x.sequence ?? x.score.sequence));
function connect(i, cursor) {
  return new Promise((resolve, reject) => {
    const origin = origins[i],
      ws = new WebSocket(
        origin.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + cursor,
      );
    sockets.push(ws);
    const state = {
      ws,
      i,
      received: new Map(),
      ordered: [],
      duplicates: 0,
      gaps: 0,
      outOfOrder: 0,
    };
    ws.on('message', (data) => {
      const at = Date.now(),
        p = JSON.parse(data);
      if (p.type === 'replay_complete') { resolve(state); return; }
      if (p.type !== 'ball') return;
      if (state.received.has(p.seq)) state.duplicates++;
      const last = state.ordered.at(-1) ?? cursor;
      if (p.seq <= last) state.outOfOrder++;
      else if (p.seq !== last + 1) state.gaps++;
      state.ordered.push(p.seq);
      state.received.set(p.seq, { p, at });
    });
    ws.on('error', reject);
    ws.on('close', () => reject(Error('Connection closed before replay completed')));
  });
}
async function wait(fn, ms = 45000) {
  const end = Date.now() + ms;
  while (!fn() && Date.now() < end) await sleep(20);
  assert.ok(fn(), 'Delivery/replay timeout');
}
try {
  const peers = await Promise.all(
    Array.from({ length: 50 }, (_, i) => connect(i % origins.length, since)),
  );
  // Use a delivery with creation time strictly after all clients connected.
  const ready = Date.now();
  const liveSeq = () =>
    peers[0].ordered.find((seq) => {
      const x = peers[0].received.get(seq);
      return Date.parse(x.p.createdAt) > ready + clocks[0].offset + clocks[0].uncertainty;
    });
  await wait(() => liveSeq() !== undefined);
  const start = liveSeq(),
    seqs = Array.from({ length: count }, (_, i) => start + i);
  await wait(() => peers.every((p) => seqs.every((s) => p.received.has(s))), count * 3500 + 45000);
  for (const seq of seqs) {
    const canonical = JSON.stringify(peers[0].received.get(seq).p.score);
    for (const peer of peers) assert.equal(JSON.stringify(peer.received.get(seq).p.score), canonical, `Score mismatch at ${seq}`);
  }
  const samples = [],
    upper = [];
  for (const p of peers)
    for (const seq of seqs) {
      const { at, p: ball } = p.received.get(seq);
      const age = at + clocks[p.i].offset - Date.parse(ball.createdAt);
      assert.ok(Number.isFinite(age), 'Missing durable creation time');
      samples.push(age);
      upper.push(age + clocks[p.i].uncertainty);
    }
  const stats = (x) => {
    x.sort((a, b) => a - b);
    const q = (p) => Math.round(x[Math.ceil(x.length * p) - 1] * 10) / 10;
    return { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) };
  };
  const dropped = peers[0],
    cursor = dropped.ordered.at(-1);
  dropped.ws.close();
  await wait(() => peers[1].received.has(cursor + 2));
  const rejoin = await connect(0, cursor);
  await wait(() => rejoin.received.has(cursor + 2));
  assert.deepEqual(rejoin.ordered.slice(0, 2), [cursor + 1, cursor + 2]);
  const rest = await req(origins[0], '/api/matches/demo/balls?since=' + cursor);
  assert.ok(rest.balls.length >= 2);
  assert.equal(rest.balls[0].seq, cursor + 1);
  const all = [...peers, rejoin];
  const result = {
    origins,
    clients: 50,
    liveBalls: seqs.length,
    samples: samples.length,
    expected: 50 * count,
    averageMs: samples.reduce((a,b)=>a+b,0)/samples.length,
    clockCalibration: clocks,
    estimatedMs: stats(samples),
    conservativeUpperBoundMs: stats(upper),
    missing: all.reduce((n, p) => n + p.gaps, 0),
    duplicates: all.reduce((n, p) => n + p.duplicates, 0),
    outOfOrder: all.reduce((n, p) => n + p.outOfOrder, 0),
    possiblyDelayed: upper.filter((x) => x >= 1000).length,
  };
  console.log(JSON.stringify(result, null, 2));
  assert.equal(result.missing, 0);
  assert.equal(result.duplicates, 0);
  assert.equal(result.outOfOrder, 0);
  assert.equal(
    result.possiblyDelayed,
    0,
    'Cannot demonstrate <1s latency with the measured clock uncertainty',
  );
} finally {
  for (const ws of sockets) ws.terminate();
}
