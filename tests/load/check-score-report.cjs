// Independently verify a saved load result against raw histograms and source
// hashes. A missed latency target is never reported as a benchmark pass.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { parseArgs } = require('node:util');
const root = path.resolve(__dirname, '../..');
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'allow-missed-latency': { type: 'boolean', default: false } },
});
const file = path.resolve(
  root,
  positionals[0] || 'docs/benchmarks/score-load-100000.json',
);
const r = JSON.parse(fs.readFileSync(file, 'utf8'));
assert(
  r.metrics && r.shardResults,
  'Benchmark did not complete: ' + (r.failure || 'no measurements'),
);
const { clients, shards, updates } = r.config;
assert.equal(r.initialCounts.length, shards);
assert.equal(r.finalCounts.length, shards);
assert.equal(r.shardResults.length, shards);
assert.equal(r.rounds.length, updates);
assert.equal(r.connectedAtStart, clients);
assert.equal(r.connectedAtEnd, clients);
assert.equal(r.expectedDeliveries, clients * updates);
assert.equal(r.failed, 0);
const tally = new Map();
function summarize(hist) {
  const sorted = [...hist.entries()].sort((a, b) => a[0] - b[0]);
  const received = sorted.reduce((sum, [, count]) => sum + count, 0);
  function q(p) {
    let n = 0;
    for (const [latency, count] of sorted) {
      n += count;
      if (n >= Math.ceil(p * received)) return latency;
    }
    return null;
  }
  return {
    received,
    p50Ms: q(0.5),
    p95Ms: q(0.95),
    p99Ms: q(0.99),
    maximumMs: sorted.at(-1)?.[0] ?? null,
    atOrAbove1000Ms: sorted.reduce((sum, [ms, n]) => sum + (ms >= 1000 ? n : 0), 0),
  };
}
for (let u = 0; u < updates; u++) {
  const perRound = new Map();
  let connectionSum = 0;
  for (let s = 0; s < shards; s++) {
    const a = r.initialCounts[s],
      b = r.finalCounts[s],
      c = r.shardResults[s];
    assert.equal(a.clients, b.clients);
    assert.equal(a.watching, a.clients);
    assert.equal(a.watchingList, a.clients);
    assert.equal(b.watching, b.clients);
    assert.equal(b.watchingList, b.clients);
    assert.equal(c.connected, a.clients);
    assert.equal(c.ready, a.clients);
    assert.equal(c.errors, 0);
    assert.equal(c.received[u], a.clients);
    connectionSum += a.clients;
    let count = 0;
    for (const [rawMs, n] of Object.entries(c.histograms[u])) {
      const ms = Number(rawMs);
      assert(Number.isSafeInteger(ms) && ms >= 0);
      assert(Number.isSafeInteger(n) && n > 0);
      count += n;
      perRound.set(ms, (perRound.get(ms) || 0) + n);
      tally.set(ms, (tally.get(ms) || 0) + n);
    }
    assert.equal(count, a.clients);
  }
  assert.equal(connectionSum, clients);
  const metrics = summarize(perRound);
  assert.deepEqual(metrics, r.rounds[u].metrics);
  assert.equal(r.rounds[u].received, clients);
  assert.equal(r.rounds[u].maximumMs, metrics.maximumMs);
}
assert.deepEqual(summarize(tally), r.metrics);
assert.equal(r.metrics.received, clients * updates);
assert.equal(r.passed, r.metrics.atOrAbove1000Ms === 0);
for (const [name, hash] of Object.entries(r.sourceSha256)) {
  const actual = createHash('sha256')
    .update(fs.readFileSync(path.join(root, name)))
    .digest('hex');
  assert.equal(actual, hash, 'Source differs from benchmark: ' + name);
}
console.log(
  'Verified actual connection counts, per-update deliveries, histogram statistics, and source SHA-256.',
);
console.log(
  JSON.stringify(
    { clients, updates, ...r.metrics, passedSubSecondGate: r.passed },
    null,
    2,
  ),
);
if (!r.passed) {
  console.warn('The strict one-second gate was missed. This is NOT a sub-second pass.');
  if (!values['allow-missed-latency']) process.exitCode = 1;
}
