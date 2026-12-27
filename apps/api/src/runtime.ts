import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { configuredAdminCredentials } from './email-auth';
import { setTimeout as delay } from 'node:timers/promises';
export const isApi = () => process.env.KB_ROLE === 'api';
export const isWorker = () => process.env.KB_ROLE === 'worker';
export function checkConfig(env: NodeJS.ProcessEnv) {
  if (!env.KB_ROLE && !env.RENDER) return;
  if (!['api', 'worker', 'combined'].includes(env.KB_ROLE || ''))
    throw Error('Set KB_ROLE to api, worker or combined');
  const demo = env.CRICKET_DATA_MODE === 'demo';
  const required = [
    'DATABASE_URL',
    'REDIS_URL',
    ...(env.KB_ROLE === 'worker'
      ? []
      : demo
        ? ['AUTH_JWT_SECRET', 'WEB_ORIGINS']
        : ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'WEB_ORIGINS']),
    // The real provider is optional at startup: the canonical simulator remains available.
  ];
  for (const k of required) if (!env[k]?.trim()) throw Error('Missing ' + k);
  if (!['real', 'demo'].includes(env.CRICKET_DATA_MODE || ''))
    throw Error('Choose real or demo data mode');
  if (env.KB_ROLE !== 'worker') {
    for (const origin of env.WEB_ORIGINS!.split(',').map((s) => s.trim())) {
      if (!origin.startsWith('https://') || new URL(origin).origin !== origin)
        throw Error('WEB_ORIGINS needs exact HTTPS origins without trailing slash');
    }
    const localAdmin = configuredAdminCredentials(env);
    if (!demo && !localAdmin && !env.ADMIN_USER_IDS?.trim() && !env.ADMIN_EMAILS?.trim())
      throw Error('Missing admin allowlist');
    if (
      !demo &&
      (!env.SUPABASE_URL!.startsWith('https://') ||
        env.SUPABASE_PUBLISHABLE_KEY!.startsWith('sb_secret_'))
    )
      throw Error('Invalid public Supabase configuration');
  }
}
// Share concurrent public reads within an API replica. Never use for account data.
export class PublicReads {
  private entries = new Map<string, { until: number; result: Promise<unknown> }>();
  constructor(private limit = 128) {}
  read<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
    const hit = this.entries.get(key);
    if (hit && hit.until > Date.now()) return hit.result as Promise<T>;
    if (this.entries.size >= this.limit)
      this.entries.delete(this.entries.keys().next().value!);
    const result = Promise.resolve().then(load);
    this.entries.set(key, { until: Date.now() + ttl, result });
    result.catch(() => {
      if (this.entries.get(key)?.result === result) this.entries.delete(key);
    });
    return result;
  }
}
// An expiring owner token limits overlap during rolling worker replacements.
export async function ownWorker(url: string) {
  const redis = new Redis(url, { commandTimeout: 2500, maxRetriesPerRequest: 1 });
  redis.on('error', (error) =>
    console.warn('Worker lease connection error', error.message),
  );
  const key = 'krikbuzz:worker:owner',
    owner = randomUUID();
  while (!(await redis.set(key, owner, 'PX', 15000, 'NX'))) await delay(1000);
  const timer = setInterval(async () => {
    try {
      if (
        await redis.eval(
          "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('PEXPIRE',KEYS[1],15000) else return 0 end",
          1,
          key,
          owner,
        )
      )
        return;
    } catch {}
    console.error('Worker ownership lost. Stopping ingestion.');
    process.exit(1);
  }, 4000);
  return async () => {
    clearInterval(timer);
    try {
      await redis.eval(
        "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end",
        1,
        key,
        owner,
      );
    } finally {
      redis.disconnect();
    }
  };
}
