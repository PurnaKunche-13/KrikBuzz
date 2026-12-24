// Exercises the real production web build and Nest routing on one local port.
// The health controller is a harmless stub; no DB connection or cricket credentials are required.
require('reflect-metadata');
const assert = require('node:assert/strict');
const { Controller, Get, Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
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
  try {
    await attachSite(app);
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    for (const path of ['/', '/admin', '/auth/callback']) {
      const r = await fetch(origin + path);
      assert.equal(r.status, 200, path);
      const html = await r.text();
      assert.ok(html.includes('data-api="/api"'), path);
      assert.ok(html.includes('data-release="0.15.10"'), path);
    }
    for (const path of ['/api/health', '/health']) {
      const r = await fetch(origin + path);
      assert.equal(r.status, 200, path);
      assert.deepEqual(await r.json(), { status: 'ok' });
    }
    console.log(
      'Combined production Next and Nest routes passed on one port (stub health controller).',
    );
  } finally {
    await app.close();
  }
})().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
