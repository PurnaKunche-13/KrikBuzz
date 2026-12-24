import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import type { FastScoreSnapshot } from '@krikbuzz/contracts';
export const scoreChannel = 'krikbuzz:score';
const key = (id: string) => 'krikbuzz:score:latest:' + id;
// Atomic compare/store/publish. A recent snapshot is available to reconnecting clients.
const script = `
local revision=tonumber(ARGV[4])
if revision>0 then
 local last=tonumber(redis.call('GET',KEYS[2]) or '0')
 if revision<last then return 0 end
 redis.call('SET',KEYS[2],ARGV[4])
end
local old=redis.call('GET',KEYS[1])
if old and revision==0 then
 local prior=cjson.decode(old)
 if tonumber(prior.receivedAt)>tonumber(ARGV[1]) then return 0 end
end
redis.call('SET',KEYS[1],ARGV[2],'EX',120)
redis.call('PUBLISH',ARGV[3],ARGV[2])
return 1
`;
@Injectable()
export class FastScoreService implements OnModuleDestroy {
  private readonly log = new Logger(FastScoreService.name);
  private readonly redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    commandTimeout: 800,
  });
  constructor() {
    this.redis.on('error', (e) => this.log.warn(e.message));
  }
  async waitReady() {
    if (this.redis.status === 'ready') return;
    await new Promise<void>((resolve, reject) => {
      const ready = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        this.redis.off('ready', ready);
        reject(Error('Score Redis unavailable at startup'));
      }, 10000);
      this.redis.once('ready', ready);
    });
  }
  ping() {
    return this.redis.ping();
  }
  writeStatus(value: unknown) {
    return this.redis.set('krikbuzz:worker:status', JSON.stringify(value), 'EX', 15);
  }
  async readStatus() {
    const status = await this.redis.get('krikbuzz:worker:status');
    return status ? JSON.parse(status) : null;
  }
  async requestCard(id: string) {
    await this.redis.eval(
      "if redis.call('SCARD',KEYS[1])<100 then redis.call('SADD',KEYS[1],ARGV[1]);redis.call('EXPIRE',KEYS[1],600) end",
      1,
      'krikbuzz:cards',
      id,
    );
  }
  takeCards() {
    return this.redis.spop('krikbuzz:cards', 3);
  }
  async publish(packet: FastScoreSnapshot) {
    return (
      (await this.redis.eval(
        script,
        2,
        key(packet.matchId),
        key(packet.matchId) + ':revision',
        String(packet.receivedAt),
        JSON.stringify(packet),
        scoreChannel,
        String(packet.match.score.feedRevision || 0),
      )) === 1
    );
  }
  async latest(id: string): Promise<FastScoreSnapshot | null> {
    try {
      const raw = await this.redis.get(key(id));
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
  onModuleDestroy() {
    this.redis.disconnect();
  }
}
