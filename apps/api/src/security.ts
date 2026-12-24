import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { z } from 'zod';
export function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
export function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, 'hex'),
    b = scryptSync(password, salt, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
  const p = schema.safeParse(value);
  if (!p.success)
    throw new BadRequestException(p.error.issues.map((i) => i.message).join('; '));
  return p.data;
}
export function uniqueError(e: unknown): never {
  if ((e as { code?: string })?.code === 'P2002')
    throw new ConflictException('This record already exists');
  throw e;
}
export const tokenKey = (value: string) =>
  createHash('sha256').update(value).digest('hex');
