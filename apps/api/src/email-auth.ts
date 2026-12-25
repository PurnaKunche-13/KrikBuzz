import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
const derive = promisify(scrypt);
const prefix = 'kb1.';
function secret() {
  const s = process.env.AUTH_JWT_SECRET;
  if (!s || Buffer.byteLength(s) < 32)
    throw new ServiceUnavailableException(
      'Email sign-in requires AUTH_JWT_SECRET (32+ characters)',
    );
  return s;
}
export async function hashEmailPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return (
    'scrypt:' +
    salt +
    ':' +
    ((await derive(password, salt, 64)) as Buffer).toString('hex')
  );
}
export async function checkEmailPassword(password: string, hash: string) {
  const [kind, salt, digest] = hash.split(':');
  if (
    kind !== 'scrypt' ||
    !/^[a-f0-9]{32}$/.test(salt || '') ||
    !/^[a-f0-9]{128}$/.test(digest || '')
  )
    return false;
  return timingSafeEqual(
    Buffer.from(digest, 'hex'),
    (await derive(password, salt, 64)) as Buffer,
  );
}
function signature(payload: string) {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}
export function issueEmailToken(id: string) {
  const payload = Buffer.from(
    JSON.stringify({ sub: id, exp: Math.floor(Date.now() / 1000) + 86400 }),
  ).toString('base64url');
  return prefix + payload + '.' + signature(payload);
}
export function isEmailToken(token: string) {
  return token.startsWith(prefix);
}
export function emailSubject(token: string) {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'kb1' || parts[1].length > 512)
    throw new UnauthorizedException('Invalid token');
  const wanted = Buffer.from(signature(parts[1])),
    received = Buffer.from(parts[2]);
  if (wanted.length !== received.length || !timingSafeEqual(wanted, received))
    throw new UnauthorizedException('Invalid token');
  let p: any;
  try {
    p = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  } catch {
    throw new UnauthorizedException('Invalid token');
  }
  if (
    typeof p.sub !== 'string' ||
    !Number.isSafeInteger(p.exp) ||
    p.exp <= Date.now() / 1000
  )
    throw new UnauthorizedException('Session expired');
  return p.sub as string;
}
export function emailAuthAvailable() {
  secret();
}
