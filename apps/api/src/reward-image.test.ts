import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  IMAGE_SIZE,
  MAX_STORED_IMAGE_BYTES,
  optimizeRewardImage,
  storeRewardImage,
  RewardImageController,
  rewardImageId,
} from './reward-image';

const makePng = () =>
  sharp({ create: { width: 1500, height: 750, channels: 3, background: 'red' } })
    .png()
    .toBuffer();
test('creates a 640 × 640 WebP without cropping a wide product', async () => {
  const output = await optimizeRewardImage(await makePng());
  const meta = await sharp(output).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.width, IMAGE_SIZE);
  assert.equal(meta.height, IMAGE_SIZE);
  assert.ok(output.length <= MAX_STORED_IMAGE_BYTES);
  assert.ok(meta.hasAlpha);
  const { data, info } = await sharp(output).raw().toBuffer({ resolveWithObject: true });
  assert.equal(data[3], 0); // padded corner is transparent
  const center = (320 * info.width + 320) * info.channels;
  assert.ok(data[center] > 220);
  assert.equal(data[center + 3], 255);
});
test('JPEG portrait and small PNG normalize to the same dimensions', async () => {
  for (const input of [
    await sharp({
      create: { width: 600, height: 1600, channels: 3, background: '#2785ff' },
    })
      .jpeg()
      .toBuffer(),
    await sharp({
      create: { width: 120, height: 120, channels: 4, background: '#f0d0a0' },
    })
      .png()
      .toBuffer(),
  ]) {
    const meta = await sharp(await optimizeRewardImage(input)).metadata();
    assert.equal(meta.width, 640);
    assert.equal(meta.height, 640);
    assert.equal(meta.format, 'webp');
  }
});
test('rejects corrupted, oversized, SVG and over-pixel-limit uploads', async () => {
  await assert.rejects(optimizeRewardImage(Buffer.from('not an image')));
  await assert.rejects(optimizeRewardImage(Buffer.alloc(10 * 1024 * 1024 + 1)));
  await assert.rejects(
    optimizeRewardImage(
      Buffer.from('<svg width="30" height="30" xmlns="http://www.w3.org/2000/svg"/>'),
    ),
  );
  const huge = await sharp({
    create: { width: 5100, height: 5100, channels: 3, background: 'white' },
  })
    .jpeg()
    .toBuffer();
  await assert.rejects(optimizeRewardImage(huge));
});
test('stores immutable WebP in existing database and deduplicates identical images; public route serves safe cached binary', async () => {
  const images = new Map<string, Uint8Array>();
  const db: any = {
    rewardImage: {
      createMany: async ({ data, skipDuplicates }: any) => {
        assert.equal(skipDuplicates, true);
        if (images.has(data.id)) return { count: 0 };
        images.set(data.id, data.data);
        return { count: 1 };
      },
      findUnique: async ({ where }: any) =>
        images.has(where.id) ? { data: images.get(where.id) } : null,
    },
  };
  const input = await makePng(),
    first = await storeRewardImage(db, input),
    second = await storeRewardImage(db, input);
  assert.deepEqual(first, second);
  assert.equal(images.size, 1);
  assert.equal(first.width, 640);
  assert.equal(first.format, 'webp');
  const id = rewardImageId(first.imageUrl);
  assert.ok(id);
  assert.equal(rewardImageId('/reward-images/../evil.webp'), undefined);
  const headers: Record<string, string> = {};
  const controller = new RewardImageController(db);
  const res = await controller.image(id + '.webp', {
    setHeader: (k, v) => {
      headers[k] = v;
    },
  });
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.match(headers['Cache-Control'], /immutable/);
  assert.equal(res.getHeaders().type, 'image/webp');
  assert.equal(res.getHeaders().length, first.bytes);
  const chunks: Buffer[] = [];
  for await (const chunk of res.getStream()) chunks.push(Buffer.from(chunk));
  assert.deepEqual(Buffer.concat(chunks), Buffer.from(images.get(id)!));
  await assert.rejects(
    controller.image('bad.svg', {
      setHeader: () => {
        throw new Error('must not cache missing image');
      },
    }),
    /Image not found/,
  );
  await assert.rejects(
    controller.image('a'.repeat(64) + '.webp', {
      setHeader: () => {
        throw new Error('must not cache missing image');
      },
    }),
    /Image not found/,
  );
});
test('database errors explain required migration instead of asking for storage key', async () => {
  const db: any = {
    rewardImage: {
      createMany: async () => {
        throw Error('missing table');
      },
    },
  };
  await assert.rejects(storeRewardImage(db, await makePng()), /Prisma migration/);
});
