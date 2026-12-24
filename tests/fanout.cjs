// Local transport benchmark. Run after building the API. No credential or provider needed.
const { Server } = require('socket.io'),
  { io } = require('socket.io-client'),
  http = require('node:http');
const { LiveGateway } = require('../apps/api/dist/live.js');
const { once } = require('node:events'),
  { setTimeout: delay } = require('node:timers/promises');
const count = Number(process.argv[2] || 100),
  frames = 20;
async function run() {
  const server = http.createServer(),
    hub = new Server(server),
    clients = [],
    samples = [],
    g = new LiveGateway(null, null, null);
  g.server = hub;
  hub.on('connection', (s) => {
    s.join('score-list');
    s.join('match:sm-1');
    s.emit('ready');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await Promise.all(
      Array.from({ length: count }, async () => {
        const c = io('http://127.0.0.1:' + server.address().port, {
          transports: ['websocket'],
          forceNew: true,
          reconnection: false,
        });
        clients.push(c);
        let previous = 0;
        c.on('score-update', (p) => {
          if (p.match.score.feedRevision !== ++previous)
            throw Error('duplicate or missed revision');
          samples.push(performance.now() - p.start);
        });
        await Promise.race([
          once(c, 'ready'),
          once(c, 'connect_error').then(([e]) => {
            throw e;
          }),
        ]);
      }),
    );
    for (let i = 1; i <= frames; i++) {
      g.scoreChanged({
        start: performance.now(),
        receivedAt: Date.now(),
        matchId: 'sm-1',
        match: {
          id: 'sm-1',
          teamA: 'Test A',
          teamB: 'Test B',
          score: {
            feedRevision: i,
            runs: i,
            wickets: 1,
            legalBalls: i,
            batting: 'Test A',
            status: 'LIVE',
            recentChips: ['1', '4', '•'],
            padding: 'x'.repeat(1400),
          },
        },
      });
      await delay(100);
    }
    for (let n = 0; n < 50 && samples.length < count * frames; n++) await delay(100);
    samples.sort((a, b) => a - b);
    const q = (p) => Number(samples[Math.ceil(samples.length * p) - 1]?.toFixed(2));
    console.log({
      clients: count,
      expected: count * frames,
      received: samples.length,
      p50ms: q(0.5),
      p95ms: q(0.95),
      p99ms: q(0.99),
      maxMs: q(1),
      over1s: samples.filter((s) => s >= 1000).length,
    });
    if (samples.length !== count * frames || q(1) >= 1000) process.exitCode = 1;
  } finally {
    clients.forEach((c) => c.close());
    hub.close();
    server.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
