// Isolated real NestJS/Socket.IO gateway, using the compiled production class.
// No provider, database, Redis, authentication or production URL is contacted.
require('reflect-metadata');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { LiveGateway } = require('../../apps/api/dist/live.js');
const { Db } = require('../../apps/api/dist/db.js');
const { AuthService } = require('../../apps/api/dist/auth.js');
const { FastScoreService } = require('../../apps/api/dist/fast-score.js');

process.env.CRICKET_DATA_MODE = 'real';

class LoadModule {}
Module({
  providers: [
    LiveGateway,
    {
      provide: Db,
      useValue: { match: { findFirst: async () => ({ id: 'sm-100000' }) } },
    },
    { provide: AuthService, useValue: {} },
    { provide: FastScoreService, useValue: { latest: async () => null } },
  ],
})(LoadModule);

async function main() {
  const app = await NestFactory.create(LoadModule, { logger: false });
  await app.listen(0, '127.0.0.1');
  const gateway = app.get(LiveGateway);
  function report(kind, extra = {}) {
    const ns = gateway.server.sockets;
    process.send({
      kind,
      clients: ns.sockets.size,
      watching: ns.adapter.rooms.get('match:sm-100000')?.size || 0,
      watchingList: ns.adapter.rooms.get('score-list')?.size || 0,
      rssBytes: process.memoryUsage().rss,
      ...extra,
    });
  }
  process.on('message', async ({ kind, packet, round }) => {
    if (kind === 'count') report('count', { round });
    if (kind === 'publish') {
      // The parent emulates the broker handoff; the Nest gateway invokes the
      // exact scoreChanged method used by LiveService's real Redis subscriber.
      gateway.scoreChanged(packet);
      report('published', { round, gatewayEndMs: Date.now() });
    }
    if (kind === 'stop') {
      await app.close();
      process.exit(0);
    }
  });
  process.on('disconnect', () => process.exit(1));
  report('listening', { port: app.getHttpServer().address().port });
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
