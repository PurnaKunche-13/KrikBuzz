import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Res,
  ServiceUnavailableException,
  StreamableFile,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { Db } from './db';
import { PublicReads } from './runtime';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const IMAGE_SIZE = 640;
export const MAX_STORED_IMAGE_BYTES = 256 * 1024;
const IMAGE_PATH = /^\/reward-images\/([a-f0-9]{64})\.webp$/;
export const rewardImageId = (path: string) => IMAGE_PATH.exec(path)?.[1];
const fileId = /^([a-f0-9]{64})\.webp$/;

// Admin uploads are decoded on the server, EXIF-oriented and stripped of metadata.
// A square transparent canvas preserves the whole product instead of cropping it.
export async function optimizeRewardImage(input: Buffer) {
  if (!input.length || input.length > MAX_IMAGE_BYTES)
    throw new BadRequestException('Choose an image up to 10 MB');
  try {
    const image = sharp(input, { limitInputPixels: 25_000_000, failOn: 'warning' });
    const meta = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(meta.format || '') || (meta.pages || 1) > 1)
      throw Error('Unsupported format');
    const resized = image.rotate().resize({
      width: IMAGE_SIZE,
      height: IMAGE_SIZE,
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    });
    for (const quality of [80, 65, 45]) {
      const result = await resized.clone().webp({ quality, effort: 3 }).toBuffer();
      if (result.length <= MAX_STORED_IMAGE_BYTES) return result;
    }
    throw Error('Image too complex');
  } catch {
    throw new BadRequestException(
      'Unable to optimize this image. Use a static JPG, PNG or WebP up to 25 megapixels and 10 MB.',
    );
  }
}

// Keep compressed binary assets separate from product records. The content hash is
// immutable, so duplicate uploads reuse the same row and URL, including after restart.
export async function storeRewardImage(db: Pick<Db, 'rewardImage'>, input: Buffer) {
  const bytes = await optimizeRewardImage(input);
  const id = createHash('sha256').update(bytes).digest('hex');
  try {
    await db.rewardImage.createMany({ data: { id, data: bytes }, skipDuplicates: true });
  } catch {
    throw new ServiceUnavailableException(
      'Image could not be saved to the database. Check database connectivity and apply the latest Prisma migration.',
    );
  }
  return {
    imageUrl: '/reward-images/' + id + '.webp',
    bytes: bytes.length,
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
    format: 'webp',
  };
}

@Controller('reward-images')
export class RewardImageController {
  private reads = new PublicReads(24);
  constructor(private db: Db) {}
  @Get(':filename')
  async image(
    @Param('filename') filename: string,
    @Res({ passthrough: true })
    response: { setHeader(name: string, value: string): void },
  ) {
    const id = fileId.exec(filename)?.[1];
    if (!id) throw new NotFoundException('Image not found');
    const row = await this.reads.read(id, 60000, async () => {
      const item = await this.db.rewardImage.findUnique({
        where: { id },
        select: { data: true },
      });
      if (!item) throw new NotFoundException('Image not found');
      return item;
    });
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    const data = Buffer.from(row.data);
    return new StreamableFile(data, { type: 'image/webp', length: data.length });
  }
}
