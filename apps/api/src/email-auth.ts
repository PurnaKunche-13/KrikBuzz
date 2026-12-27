import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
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
type EmailSession = { sub: string; exp: number; passwordBinding?: string };
function bindPassword(hash: string) {
  return createHmac('sha256', secret())
    .update('local-admin-password:' + hash)
    .digest('base64url');
}
export function issueEmailToken(id: string, adminPasswordHash?: string) {
  const payload = Buffer.from(
    JSON.stringify({
      sub: id,
      exp: Math.floor(Date.now() / 1000) + 86400,
      ...(adminPasswordHash ? { passwordBinding: bindPassword(adminPasswordHash) } : {}),
    }),
  ).toString('base64url');
  return prefix + payload + '.' + signature(payload);
}
export function isEmailToken(token: string) {
  return token.startsWith(prefix);
}
export function readEmailToken(token: string): EmailSession {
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
  if (p.passwordBinding !== undefined && typeof p.passwordBinding !== 'string')
    throw new UnauthorizedException('Invalid session');
  return p as EmailSession;
}
export function emailSubject(token: string) {
  return readEmailToken(token).sub;
}
export function assertPasswordBinding(session: EmailSession, passwordHash: string) {
  const expected = Buffer.from(bindPassword(passwordHash));
  const received = Buffer.from(session.passwordBinding || '');
  if (expected.length !== received.length || !timingSafeEqual(expected, received))
    throw new UnauthorizedException('Administrator session expired. Sign in again.');
}
export function configuredAdminCredentials(env: NodeJS.ProcessEnv) {
  const email = env.AUTH_ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.AUTH_ADMIN_PASSWORD;
  if (!email && !password) return undefined;
  if (
    !email ||
    !password ||
    !z.string().email().max(254).safeParse(email).success ||
    password.length < 12 ||
    password.length > 128
  )
    throw Error(
      'Configure both AUTH_ADMIN_EMAIL and AUTH_ADMIN_PASSWORD (12–128 characters).',
    );
  if (!env.AUTH_JWT_SECRET || Buffer.byteLength(env.AUTH_JWT_SECRET) < 32)
    throw Error(
      'Configured local administrator requires AUTH_JWT_SECRET (32+ characters).',
    );
  return { email, password };
}
export function emailAuthAvailable() {
  secret();
}
