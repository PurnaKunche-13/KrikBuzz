// Isolated loopback benchmark, two gateway processes on same clock as PostgreSQL.
import WebSocket from 'ws';
import assert from 'node:assert/strict';
const origins = process.argv.slice(2);
assert.ok(origins.length && origins.every((x) => /^http:\/\/127\.0\.0\.1:\d+$/.test(x)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function wait(fn, ms = 45000) {
  let end = Date.now() + ms;
  while (!fn() && Date.now() < end) await sleep(20);
  assert.ok(fn(), 'timeout');
}
for (const count of [50, 100, 1000, 10000, 50000, 100000, 500000, 1000000]) {
  if (count > Number(process.env.MAX_CLIENTS || 50)) break;
  const seq = (await (await fetch(origins[0] + '/api/matches/demo')).json()).score
    .sequence;
  let peers = [],
    first = Infinity,
    ready = Infinity,
    bytes = 0,
    dup = 0,
    order = 0,
    diff = 0,
    errors = 0;
  const scores = new Map(),
    ages = [],
    times = new Map();
  try {
    for (let i = 0; i < count; i++) {
      const ws = new WebSocket(
        origins[i % origins.length].replace('http', 'ws') +
          '/ws?matchId=demo&since=' +
          seq,
      );
      const p = { ws, last: seq, ready: false, seen: new Set() };
      peers.push(p);
      ws.on('error', () => errors++);
      ws.on('message', (raw) => {
        const now = Date.now(),
          b = JSON.parse(raw);
        if (b.type === 'replay_complete') p.ready = true;
        if (b.type !== 'ball') return;
        if (b.seq <= p.last) dup++;
        if (b.seq !== p.last + 1) order++;
        p.last = b.seq;
        const created = Date.parse(b.createdAt);
        if (created <= ready) return;
        first = Math.min(first, b.seq);
        if (b.seq >= first + 10) return;
        const value = JSON.stringify([
          b.score,
          b.outcome,
          b.runs,
          b.wickets,
          b.overs,
          b.runRate,
        ]);
        if (scores.has(b.seq) && scores.get(b.seq) !== value) diff++;
        scores.set(b.seq, value);
        times.set(b.seq, created);
        ages.push(now - created);
        bytes += raw.length;
        p.seen.add(b.seq);
      });
      if (i % 100 === 99) await sleep(60);
    }
    await wait(() => peers.every((p) => p.ready));
    ready = Date.now();
    await wait(() => peers.every((p) => p.seen.size >= 10));
    ages.sort((a, b) => a - b);
    const q = (n) => ages[Math.ceil(n * ages.length) - 1];
    const intervals = Array.from(
      { length: 9 },
      (_, i) => times.get(first + i + 1) - times.get(first + i),
    );
    const result = {
      count,
      first,
      deliveries: 10,
      expected: count * 10,
      received: ages.length,
      missing: peers.reduce((n, p) => n + 10 - p.seen.size, 0),
      dup,
      order,
      diff,
      errors,
      average: ages.reduce((a, b) => a + b, 0) / ages.length,
      p50: q(0.5),
      p95: q(0.95),
      p99: q(0.99),
      max: q(1),
      late: ages.filter((x) => x >= 1000).length,
      bytes,
      intervals,
    };
    console.log(JSON.stringify(result));
    assert.ok(
      !result.missing &&
        !dup &&
        !order &&
        !diff &&
        !errors &&
        !result.late &&
        q(1) < 1000 &&
        ages[0] >= 0 &&
        Math.max(...intervals) <= 3000,
    );
  } finally {
    for (const p of peers) p.ws.terminate();
  }
}
