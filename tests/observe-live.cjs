// Run from the project root after npm ci. Read-only, one client, no API key needed.
const { io } = require('socket.io-client');
const [matchId, url = 'http://localhost:4000'] = process.argv.slice(2);
if (!/^sm-\d+$/.test(matchId || ''))
  throw Error('Usage: node tests/observe-live.cjs sm-123 http://localhost:4000');
const socket = io(url, { transports: ['websocket'] });
let offset = 0,
  ready = false,
  previous = '',
  last = 0;
const samples = [];
socket.on('connect', async () => {
  ready = false;
  let best = Infinity;
  for (let i = 0; i < 5; i++) {
    const start = Date.now();
    try {
      const server = await socket.timeout(3000).emitWithAck('clock');
      const end = Date.now();
      if (end - start < best) {
        best = end - start;
        offset = server - (start + end) / 2;
      }
    } catch {}
  }
  if (!Number.isFinite(best)) {
    console.error('Clock calibration failed');
    return socket.close();
  }
  const ack = await socket
    .timeout(5000)
    .emitWithAck('watch', { matchId })
    .catch(() => null);
  if (!ack?.ok) {
    console.error('Cannot subscribe to this match');
    return socket.close();
  }
  ready = true;
  console.log('Watching', matchId, 'best clock round trip (ms)', best);
});
socket.on('connect_error', (e) => console.error(e.message));
socket.on('score-update', (p) => {
  if (!ready || p.matchId !== matchId) return;
  const now = Date.now(),
    s = p.match.score,
    signature = JSON.stringify([
      s.innings,
      s.runs,
      s.wickets,
      s.legalBalls,
      s.recentChips,
      s.status,
    ]);
  if (signature === previous) return;
  previous = signature;
  const ms = Math.round(now + offset - p.receivedAt);
  if (ms >= 0) samples.push(ms);
  console.log({
    time: new Date(now).toISOString(),
    score: s.runs + '/' + s.wickets,
    balls: s.legalBalls,
    estimatedMs: ms < 0 ? 'clock uncertainty' : ms,
    intervalMs: last ? now - last : null,
    source: s.feedRevision ? 'push' : 'poll',
  });
  last = now;
});
process.on('SIGINT', () => {
  samples.sort((a, b) => a - b);
  console.log({
    samples: samples.length,
    p95ms: samples[Math.ceil(samples.length * 0.95) - 1],
    maxMs: samples.at(-1),
    atLeastOneSecond: samples.filter((x) => x >= 1000).length,
  });
  socket.close();
  process.exit(0);
});
