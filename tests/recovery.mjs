import WebSocket from 'ws';
import assert from 'node:assert/strict';
const origin = process.argv[2],
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const head = async () =>
  (await (await fetch(origin + '/api/matches/demo')).json()).score.sequence;
const start = await head();
await Promise.all(
  [5, 30, 300].map(async (seconds) => {
    await sleep(seconds * 1000);
    const target = await head(),
      t = performance.now();
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(
        origin.replace('http', 'ws') + '/ws?matchId=demo&since=' + start,
      );
      let seq = start;
      const timer = setTimeout(() => {
        ws.terminate();
        reject(Error('timeout'));
      }, 20000);
      ws.on('message', (raw) => {
        const b = JSON.parse(raw);
        if (b.type === 'ball') assert.equal(b.seq, ++seq);
        if (b.type === 'replay_complete') {
          assert.ok(seq >= target);
          clearTimeout(timer);
          ws.close();
          console.log({
            seconds,
            start,
            target,
            seq,
            recovered: seq - start,
            ms: performance.now() - t,
          });
          resolve();
        }
      });
      ws.on('error', reject);
    });
  }),
);
