import { Controller, Get, Param, Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { Db } from './db';
import { cricketMode } from './data-mode';
import type { GoogleScoreResult } from '@krikbuzz/contracts';

export function googleGameMap(raw: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of raw.split(',')) {
    const [match, game, ...rest] = entry.trim().split('=');
    if (
      !rest.length &&
      /^sm-\d+$/.test(match || '') &&
      /^\/[gm]\/[a-zA-Z0-9_]{1,80}$/.test(game || '')
    )
      map.set(match, game);
  }
  return map;
}
const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 500) : '');
export function parseGoogleGame(
  raw: any,
  game: string,
  startsAt: Date | null,
  receivedAt: number,
): GoogleScoreResult | null {
  const i = raw?.game_results?.info;
  if (!i || i.kgmid !== game || !Array.isArray(i.teams) || i.teams.length !== 2)
    return null;
  // Explicit game mapping avoids a fuzzy search selecting a similarly named fixture.
  if (
    startsAt &&
    (!Number.isFinite(Date.parse(i.start_time)) ||
      Math.abs(Date.parse(i.start_time) - startsAt.getTime()) > 12 * 3600000)
  )
    return null;
  const teams = i.teams.map((t: any) => ({
    name: str(t.name || t.short_name || t.short_code),
    ...(typeof t.thumbnail === 'string' && t.thumbnail.startsWith('https://')
      ? { imageUrl: str(t.thumbnail) }
      : {}),
    scores: Array.isArray(t.score_per_innings)
      ? t.score_per_innings.map((s: any) => str(s.score_original)).filter(Boolean)
      : [],
  }));
  if (teams.some((t: any) => !t.name)) return null;
  return {
    state: 'available',
    source: 'Google Sports via SerpApi',
    receivedAt,
    teams,
    status: str(i.status_original || i.status),
    summary: str(i.summary_text),
    startsAt: str(i.start_time),
  };
}
const reserve = `
local n=tonumber(redis.call('GET',KEYS[1]) or '0')
if n>=tonumber(ARGV[1]) then return 0 end
redis.call('INCR',KEYS[1]);redis.call('EXPIRE',KEYS[1],86400);return 1
`;
const release = `if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0`;
@Injectable()
export class GoogleScoresService implements OnModuleDestroy {
  private redis?: Redis;
  private maps = googleGameMap(process.env.GOOGLE_SCORE_MATCH_MAP || '');
  private limit = Math.max(
    0,
    Math.min(10000, Math.floor(Number(process.env.GOOGLE_SCORE_DAILY_LIMIT) || 0)),
  );
  private ttl = Math.max(
    30,
    Math.min(3600, Number(process.env.GOOGLE_SCORE_REFRESH_SECONDS) || 60),
  );
  constructor(private db: Db) {}
  onModuleDestroy() {
    this.redis?.disconnect();
  }
  private result(state: GoogleScoreResult['state'], message: string): GoogleScoreResult {
    return {
      state,
      source: 'Google Sports via SerpApi',
      message,
      refreshSeconds: this.ttl,
    };
  }
  async score(mid: string): Promise<GoogleScoreResult> {
    if (
      cricketMode() !== 'real' ||
      process.env.GOOGLE_SCORE_ENABLED !== 'true' ||
      !process.env.SERPAPI_KEY ||
      this.limit < 1
    )
      return this.result(
        'disabled',
        'Optional Google-derived score source is not configured. See GOOGLE-SCORES.md.',
      );
    const game = this.maps.get(mid);
    if (!game)
      return this.result('unmapped', 'No Google game ID is mapped to this fixture.');
    if (!this.redis) {
      this.redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
        maxRetriesPerRequest: 1,
        commandTimeout: 2000,
      });
      this.redis.on('error', () => {});
    }
    const r = this.redis,
      key = 'kb:google:' + mid + ':' + game,
      lock = key + ':lock',
      owner = randomUUID();
    try {
      const cached = await r.get(key);
      if (cached) return JSON.parse(cached);
      if (!(await r.set(lock, owner, 'EX', 20, 'NX')))
        return this.result(
          'waiting',
          'A shared Google score refresh is already running. Try again in a few seconds.',
        );
      try {
        const again = await r.get(key);
        if (again) return JSON.parse(again);
        const m = await this.db.match.findFirst({
          where: { id: mid, source: 'sportmonks' },
          select: { startsAt: true },
        });
        if (!m) return this.result('unmapped', 'Fixture is not available.');
        const day = new Date().toISOString().slice(0, 10);
        if (!(await r.eval(reserve, 1, 'kb:google:budget:' + day, String(this.limit))))
          return this.result('limited', 'Configured daily Google lookup budget reached.');
        const url = new URL('https://serpapi.com/search.json');
        for (const [k, v] of Object.entries({
          engine: 'google_sports',
          kgmid: game,
          sp: 'cr',
          type: 'game',
          hl: 'en',
          gl: 'in',
          no_cache: 'true',
          api_key: process.env.SERPAPI_KEY!,
        }))
          url.searchParams.set(k, v);
        let value: GoogleScoreResult;
        try {
          const response = await fetch(url, {
            signal: AbortSignal.timeout(12000),
            headers: { Accept: 'application/json' },
          });
          if (!response.ok) throw new Error('Provider unavailable');
          const raw = await response.json();
          const parsed = parseGoogleGame(raw, game, m.startsAt, Date.now());
          value = parsed
            ? { ...parsed, refreshSeconds: this.ttl }
            : this.result(
                'unavailable',
                'Google did not return a verified matching game.',
              );
        } catch {
          value = this.result(
            'unavailable',
            'Google-derived score service is unavailable. No score has been fabricated.',
          );
        }
        await r.set(key, JSON.stringify(value), 'EX', Math.ceil(this.ttl));
        return value;
      } finally {
        await r.eval(release, 1, lock, owner);
      }
    } catch {
      return this.result(
        'unavailable',
        'Shared cache unavailable; lookup paused to protect the API budget.',
      );
    }
  }
}
@Controller('google-scores')
export class GoogleScoresController {
  constructor(private service: GoogleScoresService) {}
  @Get(':matchId') score(@Param('matchId') mid: string) {
    return this.service.score(mid);
  }
}
