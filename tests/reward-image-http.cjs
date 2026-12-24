// Real Nest multipart and binary HTTP routes with isolated database/authentication doubles.
// Run after the API production build. No live Supabase credentials required.
require('reflect-metadata');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { Module, UnauthorizedException } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { Db } = require('../apps/api/dist/db');
const { AuthService, AuthGuard } = require('../apps/api/dist/auth');
const { AdminController } = require('../apps/api/dist/fans');
const { RewardImageController } = require('../apps/api/dist/reward-image');

async function run() {
  const photos = new Map();
  const fakeDb = {
    rewardImage: {
      createMany: async ({ data }) => {
        if (photos.has(data.id)) return { count: 0 };
        photos.set(data.id, data.data);
        return { count: 1 };
      },
      findUnique: async ({ where }) =>
        photos.has(where.id) ? { data: photos.get(where.id) } : null,
    },
  };
  // Real AuthGuard and Roles metadata; mock only verification of bearer identity.
  const fakeAuth = {
    authenticate: async (auth) => {
      if (!['Bearer admin', 'Bearer fan'].includes(auth))
        throw new UnauthorizedException();
      return { id: 'test', role: auth === 'Bearer admin' ? 'ADMIN' : 'FAN' };
    },
  };
  class TestModule {}
  Module({
    controllers: [AdminController, RewardImageController],
    providers: [
      { provide: Db, useValue: fakeDb },
      { provide: AuthService, useValue: fakeAuth },
      AuthGuard,
    ],
  })(TestModule);
  const input = await sharp({
    create: { width: 1024, height: 400, channels: 3, background: 'orange' },
  })
    .jpeg()
    .toBuffer();
  for (const prefix of ['', '/api']) {
    const app = await NestFactory.create(TestModule, { logger: false });
    try {
      if (prefix) app.setGlobalPrefix(prefix.slice(1));
      await app.listen(0, '127.0.0.1');
      const origin = await app.getUrl();
      const upload = (token, bytes = input) => {
        const form = new FormData();
        form.append('image', new Blob([bytes], { type: 'image/jpeg' }), 'product.jpg');
        return fetch(origin + prefix + '/admin/reward-image', {
          method: 'POST',
          headers: token ? { Authorization: 'Bearer ' + token } : {},
          body: form,
        });
      };
      assert.equal((await upload()).status, 401);
      assert.equal((await upload('fan')).status, 403);
      assert.equal((await upload('admin', Buffer.from('fake image'))).status, 400);
      const r = await upload('admin');
      assert.equal(r.status, 201, await r.clone().text());
      const out = await r.json();
      assert.equal(out.width, 640);
      assert.equal(out.height, 640);
      assert.equal(out.format, 'webp');
      assert.equal(photos.size, 1);
      const duplicate = await upload('admin');
      assert.deepEqual(await duplicate.json(), out);
      assert.equal(photos.size, 1);
      const response = await fetch(origin + prefix + out.imageUrl);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /^image\/webp/);
      assert.match(response.headers.get('cache-control'), /immutable/);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      const meta = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
      assert.equal(meta.width, 640);
      assert.equal(meta.height, 640);
      const missing = await fetch(
        origin + prefix + '/reward-images/' + 'f'.repeat(64) + '.webp',
      );
      assert.equal(missing.status, 404);
      assert.ok(!missing.headers.get('cache-control')?.includes('immutable'));
      console.log(
        'Multipart admin-only upload and public WebP retrieval passed ' +
          (prefix || 'split API') +
          ' routes.',
      );
    } finally {
      await app.close();
    }
  }
}
run().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
