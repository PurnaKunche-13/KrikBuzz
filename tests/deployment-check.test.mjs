import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
async function run(healthy, falseLive = false) {
  const s = createServer((req, res) => {
    const json = (value, status = 200) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (req.url === '/' || req.url === '/admin') {
      res.setHeader('content-type', 'text/html');
      return res.end(
        healthy
          ? '<html data-api="/api" data-release="0.19.4"></html>'
          : '<html data-api=""></html>',
      );
    }
    if (!healthy) {
      res.writeHead(404, { 'content-type': 'text/html' });
      return res.end('Not found');
    }
    if (req.url === '/api/health')
      return json({ status: 'ok', release: '0.19.4', deployment: 'combined' });
    if (req.url === '/api/cricket-data/status')
      return json({
        mode: 'real',
        configured: true,
        health: 'connected',
        lastSuccess: new Date().toISOString(),
      });
    if (req.url === '/api/matches?compact=1')
      return json(
        falseLive
          ? [
              { id: 'demo', source: 'demo', score: { status: 'LIVE' } },
              { id: 'sm-123', providerState: 'NS', score: { status: 'LIVE' } },
            ]
          : [{ id: 'demo', source: 'demo', score: { status: 'LIVE' } }],
      );
    if (req.url === '/api/auth/me') return json({ message: 'Sign in required' }, 401);
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  try {
    return await exec(
      process.execPath,
      ['tests/deployment-check.mjs', 'http://127.0.0.1:' + s.address().port],
      { timeout: 10000 },
    );
  } finally {
    await new Promise((resolve) => s.close(resolve));
  }
}
test('recognizes a healthy combined deployment even between fixtures', async () => {
  const r = await run(true);
  assert.match(r.stdout, /Deployment preflight passed/);
});
test('detects the exact frontend-only failure observed on Render', async () => {
  await assert.rejects(
    run(false),
    (e) => e.code === 1 && e.stdout.includes('Next-only service cannot run the feed'),
  );
});

test('detects a not-started fixture incorrectly displayed as live', async () => {
  await assert.rejects(
    run(true, true),
    (e) => e.code === 1 && e.stdout.includes('1 mismatches'),
  );
});
