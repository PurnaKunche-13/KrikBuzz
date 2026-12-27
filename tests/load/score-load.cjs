// Multi-process local load benchmark. Uses real sockets and compiled Nest
// gateway code; IPC replaces Redis and an isolated DB double validates match ID.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { fork, spawn, execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { parseArgs } = require('node:util');

const root = path.resolve(__dirname, '../..');
const { values: args } = parseArgs({
  options: {
    clients: { type: 'string', default: '1000' },
    shards: { type: 'string', default: '1' },
    updates: { type: 'string', default: '10' },
    'interval-ms': { type: 'string', default: '3000' },
    batch: { type: 'string', default: '128' },
    'timeout-ms': { type: 'string', default: '300000' },
    python: {
      type: 'string',
      default: process.platform === 'win32' ? 'python' : 'python3',
    },
    out: { type: 'string', default: 'docs/benchmarks/local-score-load.json' },
  },
});
function int(name, min, max) {
  const value = Number(args[name]);
  assert(Number.isSafeInteger(value) && value >= min && value <= max, 'Invalid ' + name);
  return value;
}
const clients = int('clients', 1, 100000);
const shards = int('shards', 1, Math.min(clients, 100));
const updates = int('updates', 1, 100);
const interval = int('interval-ms', 1000, 30000);
const batch = int('batch', 1, 1000);
const timeout = int('timeout-ms', 10000, 900000);
assert(
  Math.ceil(clients / shards) <= 12000,
  'Use more shards: max 12,000 sockets per process',
);
const reportPath = path.resolve(root, args.out);
const all = [];
let abort;

function packet(round) {
  const receivedAt = Date.now();
  const legalBalls = 48 + round;
  return {
    matchId: 'sm-100000',
    receivedAt,
    match: {
      id: 'sm-100000',
      source: 'sportmonks',
      name: 'Synthetic T20 load fixture',
      teamA: 'Mumbai Mariners',
      teamB: 'Chennai Kingsmen',
      startsAt: '2026-01-01T12:00:00.000Z',
      score: {
        matchId: 'sm-100000',
        sequence: round,
        feedRevision: round,
        game: 1,
        innings: 1,
        runs: 80 + round,
        wickets: 2,
        legalBalls,
        extras: 4,
        target: null,
        status: 'LIVE',
        batting: 'Mumbai Mariners',
        bowling: 'Chennai Kingsmen',
        batters: [
          { name: 'Arjun Rao', runs: 32 + round, balls: 30 + round, fours: 4, sixes: 1 },
          { name: 'Rohan Das', runs: 18, balls: 16, fours: 2, sixes: 0 },
        ],
        bowlers: [
          { name: 'Kiran Shah', legalBalls: 12, runs: 15, wickets: 1, dots: 5 },
          { name: 'Dev Kumar', legalBalls: 18, runs: 22, wickets: 1, dots: 7 },
        ],
        partnership: 30 + round,
        recentChips: ['1', '4', '•', '1', '1', '1'],
        source: 'sportmonks',
        scoreAvailable: true,
        sourceReceivedAt: receivedAt,
        format: 'T20',
        venue: 'Synthetic ground',
        detailState: 'available',
        commentary: 'One run to deep cover. The batting side rotates the strike.',
        lineage: [
          {
            team: 'Mumbai Mariners',
            innings: 1,
            runs: 80 + round,
            wickets: 2,
            overs: Math.floor(legalBalls / 6) + '.' + (legalBalls % 6),
          },
        ],
      },
    },
  };
}

class Child {
  constructor(proc, name) {
    this.proc = proc;
    this.name = name;
    this.messages = [];
    this.waiters = [];
    this.exited = false;
    this.stderr = '';
    proc.on('error', (e) => this.fail(e));
    proc.on('exit', (code, signal) => {
      this.exited = true;
      if (!this.expectedExit)
        this.fail(
          Error(
            name + ' exited ' + code + '/' + signal + ': ' + this.stderr.slice(-1500),
          ),
        );
    });
    proc.stderr?.on('data', (d) => {
      this.stderr = (this.stderr + d).slice(-3000);
    });
    all.push(this);
  }
  push(message) {
    if (message.kind === 'ramp') {
      this.ready = message.ready;
      return;
    }
    if (message.kind === 'result' && message.errors) {
      this.failureReport = message;
      this.fail(Error(this.name + ': ' + JSON.stringify(message.examples)));
    }
    this.messages.push(message);
    for (const waiter of this.waiters.slice()) {
      const index = this.messages.findIndex(waiter.predicate);
      if (index < 0) continue;
      clearTimeout(waiter.timer);
      this.waiters.splice(this.waiters.indexOf(waiter), 1);
      waiter.resolve(this.messages.splice(index, 1)[0]);
    }
  }
  fail(error) {
    if (!this.error) this.error = error;
    for (const w of this.waiters.splice(0)) {
      clearTimeout(w.timer);
      w.reject(this.error);
    }
    if (!this.expectedExit) abort?.(this.error);
  }
  wait(kind, round) {
    const predicate = (m) =>
      m.kind === kind && (round === undefined || m.round === round);
    const index = this.messages.findIndex(predicate);
    if (index >= 0) return Promise.resolve(this.messages.splice(index, 1)[0]);
    if (this.error) return Promise.reject(this.error);
    return new Promise((resolve, reject) => {
      const waiter = { predicate, resolve, reject };
      waiter.timer = setTimeout(() => {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        reject(Error(this.name + ' timeout waiting for ' + kind));
      }, timeout);
      this.waiters.push(waiter);
    });
  }
  stop() {
    this.expectedExit = true;
    if (!this.exited) this.proc.kill();
  }
}
function gateway(i) {
  const child = new Child(
    fork(path.join(__dirname, 'score-gateway.cjs'), [], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      execArgv: ['--max-old-space-size=640'],
      env: { ...process.env, CRICKET_DATA_MODE: 'real' },
    }),
    'gateway-' + i,
  );
  child.proc.on('message', (m) => child.push(m));
  return child;
}
function audience(i, port, count) {
  const child = new Child(
    spawn(
      args.python,
      [
        '-u',
        path.join(__dirname, 'score-clients.py'),
        '--port',
        String(port),
        '--clients',
        String(count),
        '--updates',
        String(updates),
        '--batch',
        String(batch),
        '--timeout',
        String(Math.ceil(timeout / 1000) + Math.ceil((updates * interval) / 1000)),
      ],
      { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] },
    ),
    'audience-' + i,
  );
  let buffer = '';
  child.proc.stdout.on('data', (data) => {
    buffer += data;
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      try {
        child.push(JSON.parse(line));
      } catch (e) {
        child.fail(e);
      }
    }
  });
  return child;
}
function metrics(h) {
  const sorted = [...h.entries()].sort((a, b) => a[0] - b[0]);
  const received = sorted.reduce((n, [, c]) => n + c, 0);
  function percentile(q) {
    const target = Math.ceil(received * q);
    let seen = 0;
    for (const [ms, n] of sorted) {
      seen += n;
      if (seen >= target) return ms;
    }
    return null;
  }
  return {
    received,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    maximumMs: sorted.at(-1)?.[0] ?? null,
    atOrAbove1000Ms: sorted.reduce((n, [ms, count]) => n + (ms >= 1000 ? count : 0), 0),
  };
}
function summarizeHistogram(target, values) {
  for (const [ms, n] of Object.entries(values)) {
    const key = Number(ms);
    target.set(key, (target.get(key) || 0) + n);
  }
}
function writeReport(report) {
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
}
function checkCounts(reports, expected, step) {
  reports.forEach((r, i) => {
    assert.equal(r.clients, expected[i], step + ': actual connection count');
    assert.equal(r.watching, expected[i], step + ': selected-match room count');
    assert.equal(r.watchingList, expected[i], step + ': score-list room count');
  });
}
const report = {
  benchmark: 'Krikbuzz real local score gateway fan-out',
  protocol: 'Engine.IO v4 / Socket.IO WebSocket (loopback TCP, no TLS)',
  scope:
    'Production-built NestJS LiveGateway and real public subscriptions; synthetic score source, parent IPC instead of Redis, isolated match lookup double; no public provider, database, browser, or authenticated activity load.',
  startedAt: new Date().toISOString(),
  config: { clients, shards, updates, intervalMs: interval, handshakeBatch: batch },
  environment: {
    platform: process.platform,
    arch: process.arch,
    logicalCpus: os.availableParallelism(),
    ramBytes: os.totalmem(),
    node: process.version,
    python: execFileSync(args.python, ['--version'], { encoding: 'utf8' }).trim(),
    socketIo: require('socket.io/package.json').version,
    openFileLimit:
      process.platform === 'linux'
        ? fs
            .readFileSync('/proc/self/limits', 'utf8')
            .split('\n')
            .find((s) => s.startsWith('Max open files'))
            ?.trim()
        : 'not measured',
  },
  sourceSha256: Object.fromEntries(
    [
      'apps/api/src/live.ts',
      'apps/api/src/fast-score.ts',
      'tests/load/score-gateway.cjs',
      'tests/load/score-clients.py',
      'tests/load/score-load.cjs',
    ].map((name) => [
      name,
      createHash('sha256')
        .update(fs.readFileSync(path.join(root, name)))
        .digest('hex'),
    ]),
  ),
  rounds: [],
};
const stopAll = () => all.forEach((c) => c.stop());
process.on('SIGINT', () => {
  stopAll();
  process.exit(130);
});
process.on('SIGTERM', () => {
  stopAll();
  process.exit(143);
});

async function main() {
  const started = Date.now();
  const expected = Array.from(
    { length: shards },
    (_, i) => Math.floor(clients / shards) + (i < clients % shards ? 1 : 0),
  );
  const gateways = Array.from({ length: shards }, (_, i) => gateway(i));
  const active = await Promise.all(gateways.map((g) => g.wait('listening')));
  const audiences = active.map((r, i) => audience(i, r.port, expected[i]));
  const progress = setInterval(() => {
    const ready = audiences.reduce((n, a) => n + (a.ready || 0), 0);
    console.log('Ramp:', ready + '/' + clients, 'subscriptions acknowledged');
  }, 5000);
  try {
    await Promise.all(audiences.map((a) => a.wait('ready')));
  } finally {
    clearInterval(progress);
  }
  const counts = async (round) => {
    const pending = gateways.map((g) => g.wait('count', round));
    gateways.forEach((g) => g.proc.send({ kind: 'count', round }));
    return Promise.all(pending);
  };
  report.initialCounts = await counts(0);
  checkCounts(report.initialCounts, expected, 'initial barrier');
  report.rampMs = Date.now() - started;
  console.log('All', clients, 'real clients simultaneously connected and subscribed.');
  // Hold briefly to ensure the audience remains connected before publishing.
  await delay(1000);
  report.payloadBytes = [];
  let next = performance.now();
  for (let round = 1; round <= updates; round++) {
    await delay(Math.max(0, next - performance.now()));
    const score = packet(round);
    next += interval;
    report.payloadBytes.push(
      Buffer.byteLength('42' + JSON.stringify(['score-update', score])),
    );
    const dispatched = gateways.map((g) => g.wait('published', round));
    const received = audiences.map((a) => a.wait('round', round));
    gateways.forEach((g) => g.proc.send({ kind: 'publish', packet: score, round }));
    const gatewayStats = await Promise.all(dispatched);
    checkCounts(gatewayStats, expected, 'round ' + round);
    const audienceStats = await Promise.all(received);
    audienceStats.forEach((r, i) => {
      assert.equal(r.received, expected[i], 'round ' + round + ': lost delivery');
      assert.equal(r.connected, expected[i], 'round ' + round + ': disconnected client');
    });
    const max = Math.max(...audienceStats.map((r) => r.maximumMs));
    console.log(
      'Round',
      round + '/' + updates,
      clients + '/' + clients,
      'received; max',
      max + 'ms',
    );
    report.rounds.push({
      round,
      publisherTimestampMs: score.receivedAt,
      gatewayEmitMaxMs: Math.max(
        ...gatewayStats.map((r) => r.gatewayEndMs - score.receivedAt),
      ),
      received: audienceStats.reduce((sum, r) => sum + r.received, 0),
      maximumMs: max,
    });
  }
  report.finalCounts = await counts(updates + 1);
  checkCounts(report.finalCounts, expected, 'final barrier');
  const awaiting = audiences.map((a) => a.wait('result'));
  // A normal exit after writing the report is intentional.
  audiences.forEach((a) => {
    a.expectedExit = true;
    a.proc.stdin.write('report\n');
  });
  const results = await Promise.all(awaiting);
  report.shardResults = results;
  const aggregate = new Map();
  for (let index = 0; index < updates; index++) {
    const hist = new Map();
    results.forEach((r, i) => {
      assert.equal(r.errors, 0);
      assert.equal(r.connected, expected[i]);
      assert.equal(r.received[index], expected[i]);
      summarizeHistogram(hist, r.histograms[index]);
    });
    report.rounds[index].metrics = metrics(hist);
    for (const [ms, count] of hist) aggregate.set(ms, (aggregate.get(ms) || 0) + count);
  }
  report.metrics = metrics(aggregate);
  report.expectedDeliveries = clients * updates;
  report.connectedAtStart = report.initialCounts.reduce((n, r) => n + r.clients, 0);
  report.connectedAtEnd = report.finalCounts.reduce((n, r) => n + r.clients, 0);
  report.failed = results.reduce((n, r) => n + r.errors, 0);
  report.elapsedMs = Date.now() - started;
  report.passed =
    report.metrics.received === report.expectedDeliveries &&
    report.metrics.atOrAbove1000Ms === 0 &&
    report.failed === 0;
  console.log(JSON.stringify({ passed: report.passed, ...report.metrics }, null, 2));
  if (!report.passed) process.exitCode = 1;
}
const failure = new Promise((_, reject) => {
  abort = reject;
});
Promise.race([main(), failure])
  .catch((error) => {
    report.passed = false;
    report.failure = String(error);
    report.audienceFailures = all
      .filter((c) => c.failureReport)
      .map((c) => ({
        name: c.name,
        result: c.failureReport,
      }));
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    report.finishedAt = new Date().toISOString();
    writeReport(report);
    console.log('Report saved:', reportPath);
    stopAll();
  });
