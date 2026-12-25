// Exercises the real production web build and Nest routing on one local port.
// The health controller is a harmless stub; no DB connection or cricket credentials are required.
require('reflect-metadata');
const assert = require('node:assert/strict');
const { Controller, Get, Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { NativeHub } = require('../apps/api/dist/native-hub');
const { WebSocket } = require('ws');
const { Server } = require('socket.io');
const { io } = require('socket.io-client');
const { initialScore } = require('../apps/api/dist/engine');
const { attachSite } = require('../apps/api/dist/site');
process.env.KB_SINGLE_SITE = 'true';
process.env.NODE_ENV = 'production';
class TestHealth {
  health() {
    return { status: 'ok' };
  }
}
Controller()(TestHealth);
Get('health')(
  TestHealth.prototype,
  'health',
  Object.getOwnPropertyDescriptor(TestHealth.prototype, 'health'),
);
class TestModule {}
Module({ controllers: [TestHealth] })(TestModule);
(async () => {
  const app = await NestFactory.create(TestModule, { logger: false });
  const score = initialScore('demo', 'A', 'B');
  score.sequence = 1;
  const hub = new NativeHub({
    match: { findUnique: async () => ({ sequence: 1 }) },
    ballEvent: {
      findMany: async ({ where }) =>
        where.sequence.gt === 0
          ? [{ matchId: 'demo', sequence: 1, outcome: 'DOT', score }]
          : [],
    },
  });
  let socketServer;
  try {
    await attachSite(app);
    await app.init();
    socketServer = new Server(app.getHttpServer());
    socketServer.on('connection', (socket) => socket.on('ping-test', (ack) => ack('ok')));
    hub.attach(app.getHttpServer());
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    for (const path of ['/', '/admin', '/auth/callback']) {
      const r = await fetch(origin + path);
      assert.equal(r.status, 200, path);
      const html = await r.text();
      assert.ok(html.includes('data-api="/api"'), path);
      assert.ok(html.includes('data-release="0.18.0"'), path);
    }
    for (const path of ['/api/health', '/health']) {
      const r = await fetch(origin + path);
      assert.equal(r.status, 200, path);
      assert.deepEqual(await r.json(), { status: 'ok' });
    }
    const ws = new WebSocket(origin.replace(/^http/, 'ws') + '/ws?matchId=demo&since=0');
    const native = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('native WS timeout')), 3000);
      ws.once('message', (raw) => {
        clearTimeout(timer);
        resolve(JSON.parse(raw));
      });
      ws.once('error', reject);
    });
    assert.equal(native.type, 'ball');
    assert.equal(native.seq, 1);
    ws.close();
    const sio = io(origin, { transports: ['websocket'], reconnection: false });
    try {
      assert.equal(await sio.timeout(3000).emitWithAck('ping-test'), 'ok');
    } finally {
      sio.close();
    }
    console.log(
      'Combined production Next, Nest, Socket.IO and native /ws passed on one port (stub health and replay DB).',
    );
  } finally {
    hub.onModuleDestroy();
    socketServer?.disconnectSockets(true);
    await app.close();
  }
})().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
