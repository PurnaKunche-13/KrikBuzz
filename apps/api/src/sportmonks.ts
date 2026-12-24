import { updatePractice } from './practice';
import { pollPolicy } from './poll-policy';
import { isApi, isWorker, PublicReads } from './runtime';
import { pushSchema } from './feed-input';
import { timingSafeEqual } from 'node:crypto';
import {
  Post,
  Headers,
  Body,
  UnauthorizedException,
  BadRequestException,
  ServiceUnavailableException,
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
  Controller,
  Get,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { Score, Outcome, FastScoreSnapshot } from '@krikbuzz/contracts';
import { Db, lockMatch } from './db';
import { cricketMode } from './data-mode';
import { detailedScorecard } from './scorecard';
import { classifyDelivery } from './match-reports';
import { FastScoreService } from './fast-score';
import { cricketStatus } from './provider-status';
import {
  ProviderRequestError,
  endpointLabel,
  providerFailure,
  retryableParameters,
  publicProviderMessage,
  retryAfterMs,
  hasNextPage,
} from './provider-request';
type Obj = Record<string, any>;
const cardInclude =
  'localteam,visitorteam,runs,batting,bowling,lineup,scoreboards,venue,league';
const include = cardInclude + ',balls.score';
const scheduleInclude = 'localteam,visitorteam,runs,venue,league';
const coreInclude = 'localteam,visitorteam,runs';
type LiveRead = { rows: Obj[]; complete: boolean };
const obj = (x: any): Obj => (x?.data && !Array.isArray(x.data) ? x.data : x || {});
const arr = (x: any): Obj[] =>
  Array.isArray(x) ? x : Array.isArray(x?.data) ? x.data : [];
const numeric = (x: any): number | null =>
  x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x))
    ? Number(x)
    : null;
const n = (x: any) => numeric(x) ?? 0;
const setting = (raw: string | undefined, fallback: number, max: number) => {
  const x = Number(raw);
  return Number.isFinite(x) && x > 0 ? Math.min(max, Math.ceil(x)) : fallback;
};
const id = (x: any) => (x === undefined || x === null ? '' : String(x));
const inning = (x: any) => Math.max(1, Number(String(x ?? '1').replace(/^S/i, '')) || 1);
const legalBalls = (x: any) => {
  const s = String(x ?? '0');
  const [a, b = '0'] = s.split('.');
  return Math.max(0, n(a) * 6 + Math.min(6, n(b[0])));
};
const bool = (x: any) => x === true || x === 1 || x === '1' || x === 'true';
const date = (x: any) => {
  if (!x) return null;
  const d = new Date(x);
  return Number.isFinite(d.getTime()) ? d : null;
};
const hash = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const statusOf = (f: Obj) => cricketStatus(f.status, f.live, f.starting_at);
function names(f: Obj) {
  const a = obj(f.localteam),
    b = obj(f.visitorteam);
  return {
    teamA: String(a.name || 'Team ' + id(f.localteam_id)),
    teamB: String(b.name || 'Team ' + id(f.visitorteam_id)),
  };
}
function normalize(f: Obj, sequence: number): Score {
  const { teamA, teamB } = names(f),
    team = (teamId: any) =>
      id(teamId) === id(f.localteam_id)
        ? teamA
        : id(teamId) === id(f.visitorteam_id)
          ? teamB
          : 'Team unavailable';
  const teamImages: Record<string, string> = {};
  for (const [name, t] of [
    [teamA, obj(f.localteam)],
    [teamB, obj(f.visitorteam)],
  ] as const) {
    if (typeof t.image_path === 'string' && t.image_path.startsWith('https://'))
      teamImages[name] = t.image_path;
  }
  const players = arr(f.lineup),
    player = (playerId: any) =>
      String(
        players.find((p) => id(p.id) === id(playerId))?.fullname ||
          'Player ' + id(playerId),
      );
  const innings = arr(f.runs)
    .filter(
      (r) =>
        numeric(r.score) !== null &&
        numeric(r.wickets) !== null &&
        numeric(r.overs) !== null,
    )
    .sort((a, b) => inning(a.inning) - inning(b.inning));
  const status = statusOf(f),
    activeStatus = String(f.status || '').trim(),
    reportedInnings = /^([1-4])(?:st|nd|rd|th) innings?$/i.exec(activeStatus)?.[1];
  const current = reportedInnings
    ? innings.find((r) => inning(r.inning) === Number(reportedInnings))
    : innings.at(-1);
  const iv = current ? inning(current.inning) : Number(reportedInnings || 1);
  const tossTeam = team(f.toss_won_team_id),
    choice = String(f.elected || '')
      .trim()
      .toLowerCase();
  const other = (name: string) => (name === teamA ? teamB : name === teamB ? teamA : '');
  const inferred =
    status === 'LIVE' &&
    reportedInnings === '1' &&
    (tossTeam === teamA || tossTeam === teamB)
      ? /^(bat|batting)$/.test(choice)
        ? tossTeam
        : /^(bowl|bowling|field|fielding)$/.test(choice)
          ? other(tossTeam)
          : ''
      : '';
  const bt = current ? team(current.team_id) : inferred;
  const bat = arr(f.batting).filter(
    (b) =>
      inning(b.scoreboard) === iv && current && id(b.team_id) === id(current.team_id),
  );
  const bowl = arr(f.bowling).filter((b) => inning(b.scoreboard) === iv);
  const batters = bat
    .filter((b) => numeric(b.score) !== null && numeric(b.ball) !== null)
    .map((b) => ({
      name: player(b.player_id),
      runs: n(b.score),
      balls: n(b.ball),
      fours: n(b.four_x),
      sixes: n(b.six_x),
      out: n(b.fow_score) > 0 || !!b.bowling_player_id || !!b.catch_stump_player_id,
    }));
  const bowlers = bowl
    .filter(
      (b) =>
        numeric(b.overs) !== null &&
        numeric(b.runs) !== null &&
        numeric(b.wickets) !== null,
    )
    .map((b) => ({
      name: player(b.player_id),
      balls: legalBalls(b.overs),
      runs: n(b.runs),
      wickets: n(b.wickets),
    }));
  const extrasRow = arr(f.scoreboards).find(
    (r) =>
      r.type === 'extra' &&
      inning(r.scoreboard) === iv &&
      current &&
      id(r.team_id) === id(current.team_id),
  );
  const extrasTotal = extrasRow ? numeric(extrasRow.total) : null;
  return {
    matchId: 'sm-' + id(f.id),
    sequence,
    game: 1,
    innings: iv,
    runs: n(current?.score),
    wickets: n(current?.wickets),
    legalBalls: legalBalls(current?.overs),
    extras: extrasTotal ?? 0,
    extrasAvailable: extrasTotal !== null,
    scoreAvailable: !!current,
    source: 'sportmonks',
    teamImages,
    target: numeric(f.rpc_target),
    status,
    batting: bt,
    bowling: bt === teamA ? teamB : bt === teamB ? teamA : '',
    providerStatus: String(f.status || 'Status unavailable'),
    note: String(f.note || ''),
    format: String(f.type || ''),
    venue: [obj(f.venue).name, obj(f.venue).city].filter(Boolean).join(', '),
    toss: f.toss_won_team_id
      ? team(f.toss_won_team_id) + (f.elected ? ' elected ' + f.elected : ' won the toss')
      : undefined,
    lineage: innings.map((r) => ({
      team: team(r.team_id),
      innings: inning(r.inning),
      runs: n(r.score),
      wickets: n(r.wickets),
      overs: String(r.overs),
    })),
    lineup: players
      .filter((p) => p.fullname)
      .map((p) => ({
        id: id(p.id),
        name: String(p.fullname),
        team: team(p.lineup?.team_id ?? p.team_id),
        role: obj(p.position).name,
      })),
    batters,
    bowlers,
  };
}
function delivery(
  f: Obj,
  b: Obj,
  current: Score,
): { outcome: Outcome; score: Score; fingerprint: string } {
  const result = obj(b.score),
    label = typeof result.name === 'string' ? result.name : 'Outcome unavailable',
    runs = numeric(result.runs);
  const classified = classifyDelivery(b);
  const outcome: Outcome = classified.wicket
    ? 'WICKET'
    : classified.nb
      ? 'NO_BALL'
      : classified.wide
        ? 'WIDE'
        : classified.four
          ? 'FOUR'
          : classified.six
            ? 'SIX'
            : classified.dot
              ? 'DOT'
              : classified.kind === 'extra'
                ? 'UNKNOWN'
                : runs === 1
                  ? 'ONE'
                  : runs === 2
                    ? 'TWO'
                    : runs === 3
                      ? 'THREE'
                      : 'UNKNOWN';
  const player = (pid: any) =>
    arr(f.lineup).find((p) => id(p.id) === id(pid))?.fullname ||
    (pid ? 'Player ' + id(pid) : 'Player unavailable');
  const batter = String(player(b.batsman_id)),
    bowler = String(player(b.bowler_id)),
    deliveryLabel = b.ball !== undefined && b.ball !== null ? String(b.ball) : 'Delivery';
  const fingerprint = hash({
    ball: b.ball,
    scoreboard: b.scoreboard,
    team: b.team_id,
    bat: b.batsman_id,
    bowl: b.bowler_id,
    result: {
      id: result.id,
      name: result.name,
      runs: result.runs,
      wicket: result.is_wicket,
    },
  });
  // Provider scores are authoritative snapshots. A historical delivery isn't an innings-total snapshot.
  return {
    outcome,
    fingerprint,
    score: {
      ...current,
      scoreAvailable: false,
      extrasAvailable: false,
      batters: undefined,
      bowlers: undefined,
      inningsDetails: undefined,
      lineage: undefined,
      lineup: undefined,
      innings: inning(b.scoreboard ?? b.inning ?? current.innings),
      lastBatter: batter,
      lastBowler: bowler,
      deliveryLabel,
      deliveryOutcome: label,
      lastOutcome: outcome,
      commentary: bowler + ' to ' + batter + ' — ' + label,
    },
  };
}
@Injectable()
export class SportmonksService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(SportmonksService.name);
  private timer?: NodeJS.Timeout;
  private busy = false;
  private lastSchedule = 0;
  private lastSuccess: string | null = null;
  private lastError: string | null = null;
  private retryAfter = 0;
  private detailQueue = new Set<string>();
  private detailLast = new Map<string, number>();
  private liveSource: 'livescores' | 'fixtures-fallback' | null = null;
  private liveFields = scheduleInclude;
  private liveRetryAt = 0;
  private liveFallbackReason: string | null = null;
  private liveFailures = 0;
  private liveRetryAfter = 0;
  private liveCount: number | null = null;
  private lastScheduleSuccess: string | null = null;
  private scheduleRetryAt = 0;
  private detailByFixtureUntil = 0;
  private detailRound = 0;
  private hourlyBudget = setting(
    process.env.SPORTMONKS_MAX_CALLS_PER_HOUR,
    1800,
    1000000,
  );
  private detailBusy = false;
  private lastFull = 0;
  private detailError: string | null = null;
  private signals = new Map<string, string>();
  private dirty = false;
  private fullTimes: number[] = [];
  private archiveTimes: number[] = [];
  private lastDetailMs: number | null = null;
  private liveUsage() {
    return this.liveSource === 'fixtures-fallback'
      ? this.policy.fallbackUsage
      : this.policy.primaryUsage;
  }
  private detailQuota() {
    return Math.floor((this.hourlyBudget - this.liveUsage()) * 0.7);
  }
  private archiveQuota() {
    return this.hourlyBudget - this.liveUsage() - this.detailQuota();
  }
  private reserve(
    path: string,
    fields: string | undefined,
    scheduled = false,
    detailLane = false,
  ) {
    const now = Date.now(),
      recent = (t: number) => t > now - 3600000;
    this.requestTimes = this.requestTimes.filter(recent);
    this.fullTimes = this.fullTimes.filter(recent);
    this.archiveTimes = this.archiveTimes.filter(recent);
    if (this.requestTimes.length >= this.hourlyBudget)
      throw new Error('Configured cricket API request budget reached');
    if (!scheduled && path !== 'livescores' && !detailLane) {
      if (this.archiveTimes.length >= this.archiveQuota())
        throw new Error('Archive budget reached');
      this.archiveTimes.push(now);
    } else if (!scheduled && (detailLane || fields !== scheduleInclude)) {
      if (this.fullTimes.length >= this.detailQuota())
        throw new Error('Live details budget reached');
      this.fullTimes.push(now);
    }
    this.requestTimes.push(now);
  }
  private async pollLoop() {
    if (this.stopped) return;
    const start = Date.now();
    await this.tickLive();
    if (!this.stopped)
      this.timer = setTimeout(
        () => void this.pollLoop(),
        Math.max(
          10,
          this.effectiveInterval() - (Date.now() - start),
          this.retryAfter - Date.now(),
          this.liveRetryAfter - Date.now(),
        ),
      );
  }

  private policy = pollPolicy(
    this.hourlyBudget,
    Math.max(250, setting(process.env.SPORTMONKS_POLL_MS, 2500, 3600000)),
  );
  private interval = this.policy.base;
  private fallbackDiscoveryAt = 0;
  private fallbackRound = 0;
  private fallbackLane: 'discovery' | 'fixture' | null = null;
  private effectiveInterval() {
    return this.liveSource === 'fixtures-fallback'
      ? this.activeLive.size
        ? this.policy.targetMs
        : this.policy.fallbackIdleMs
      : this.activeLive.size
        ? this.interval
        : this.policy.idleMs;
  }
  private pushed = new Set(
    (process.env.PUSH_MATCH_IDS || '')
      .split(',')
      .map((x) => x.trim())
      .filter(
        (x) => /^sm-\d+$/.test(x) && (process.env.FEED_PUSH_SECRET || '').length >= 32,
      ),
  );
  private pushedAt = new Map<string, number>();
  private lastChange = new Map<string, { hash: string; at: number }>();
  private owned(mid: string) {
    return this.activeLive.has(mid) || this.pushed.has(mid);
  }

  private backgroundTimer?: NodeJS.Timeout;
  private backgroundBusy = false;
  private stopped = false;
  private activeLive = new Set<string>();
  private lastLiveHash = new Map<string, string>();
  private fallbackUntil = 0;
  private requestTimes: number[] = [];
  private persisted = new Map<string, Promise<void>>();
  private pending = 0;
  private lastFetchMs: number | null = null;
  private lastDispatchMs: number | null = null;
  private persistenceError: string | null = null;
  private lastBackgroundError: string | null = null;
  private scheduleInterval = Math.max(
    60000,
    Number(process.env.SPORTMONKS_SCHEDULE_MS) || 300000,
  );
  constructor(
    private db: Db,
    private fast: FastScoreService,
  ) {}
  status() {
    return {
      liveSource: this.liveSource,
      liveFallbackReason: this.liveFallbackReason,
      liveCount: this.liveCount,
      lastScheduleSuccess: this.lastScheduleSuccess,
      liveRetryAt: this.liveRetryAt ? new Date(this.liveRetryAt).toISOString() : null,
      detailFetchMs: this.lastDetailMs,
      detailError: this.detailError,
      callsLastHour: this.requestTimes.filter((t) => t > Date.now() - 3600000).length,
      hourlyBudget: this.hourlyBudget,
      liveRequestsPerHour: this.liveUsage(),
      detailQuota: this.detailQuota(),
      archiveQuota: this.archiveQuota(),
      pushMatches: [...this.pushed],
      pushLastReceived: Object.fromEntries(this.pushedAt),
      mode: cricketMode(),
      provider: cricketMode() === 'real' ? 'Sportmonks' : 'Simulator',
      configured:
        cricketMode() === 'demo' ||
        this.pushed.size > 0 ||
        !!process.env.SPORTMONKS_API_TOKEN,
      health:
        cricketMode() === 'demo'
          ? 'demo'
          : !process.env.SPORTMONKS_API_TOKEN && !this.pushed.size
            ? 'unconfigured'
            : this.lastError ||
                (this.lastSuccess &&
                  Date.now() - Date.parse(this.lastSuccess) >
                    Math.max(60000, this.effectiveInterval() * 4))
              ? 'degraded'
              : this.lastSuccess
                ? 'connected'
                : 'connecting',
      lastSuccess: this.lastSuccess,
      pollMs: this.effectiveInterval(),
      configuredPollMs: this.interval,
      perFixturePollMs:
        this.liveSource === 'fixtures-fallback' && this.activeLive.size
          ? this.policy.targetMs * this.activeLive.size
          : this.effectiveInterval(),
      fallbackLane: this.fallbackLane,
      message: this.lastError,
      providerFetchMs: this.lastFetchMs,
      dispatchMs: this.lastDispatchMs,
      pendingPersistence: this.pending,
      persistenceError: this.persistenceError,
      backgroundError: this.lastBackgroundError,
    };
  }
  private heartbeat?: NodeJS.Timeout;
  private reads = new PublicReads();
  sharedStatus() {
    if (!isApi()) return this.status();
    return this.reads.read(
      'status',
      1000,
      async () =>
        (await this.fast.readStatus().catch(() => null)) ?? {
          ...this.status(),
          health: 'degraded',
          message: 'Waiting for feed worker heartbeat',
        },
    );
  }
  async onModuleInit() {
    if (isApi()) return;
    if (cricketMode() === 'real' && process.env.SPORTMONKS_API_TOKEN)
      await this.fast.waitReady();
    if (isWorker()) {
      const report = () =>
        void this.fast
          .writeStatus(this.status())
          .catch(() => this.logger.warn('Cannot publish feed status'));
      report();
      this.heartbeat = setInterval(report, 2000);
    }
    if (cricketMode() !== 'real' || !process.env.SPORTMONKS_API_TOKEN) return;
    this.backgroundTimer = setInterval(() => void this.tickBackground(), 5000);
    void this.pollLoop();
    void this.tickBackground();
  }
  async onModuleDestroy() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    if (this.backgroundTimer) clearInterval(this.backgroundTimer);
    await Promise.allSettled([...this.persisted.values()]);
  }
  requestDetail(matchId: string) {
    if (
      cricketMode() === 'real' &&
      /^sm-\d+$/.test(matchId) &&
      Date.now() - (this.detailLast.get(matchId) || 0) > 300000 &&
      this.detailQueue.size < 100
    ) {
      if (isApi()) {
        if (this.detailLast.size > 2000) this.detailLast.clear();
        this.detailLast.set(matchId, Date.now());
        void this.fast.requestCard(matchId).catch(() => this.detailLast.delete(matchId));
      } else this.detailQueue.add(matchId);
    }
  }
  private async request(
    path: string,
    params: Record<string, string>,
    single = false,
    scheduled = false,
    detailLane = false,
  ) {
    this.reserve(path, params.include, scheduled, detailLane);
    const url = new URL('https://cricket.sportmonks.com/api/v2.0/' + path);
    url.searchParams.set('api_token', (process.env.SPORTMONKS_API_TOKEN || '').trim());
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(
          scheduled ? Math.max(3000, Math.min(8000, 2 * this.interval)) : 15000,
        ),
        headers: { Accept: 'application/json' },
        redirect: 'error',
      });
    } catch {
      throw new ProviderRequestError(endpointLabel(path), 0, 'upstream');
    }
    if (!response.ok) {
      if (response.status === 429)
        this.retryAfter = Date.now() + retryAfterMs(response.headers.get('retry-after'));
      if (response.status === 401 || (response.status === 403 && scheduled))
        this.retryAfter = Date.now() + 300000;
      // The request timeout also bounds body consumption. No raw error body is published.
      const body = await response.text().catch(() => '');
      throw providerFailure(path, response.status, body.slice(0, 4096));
    }
    let result: any;
    try {
      result = await response.json();
    } catch {
      throw new ProviderRequestError(
        endpointLabel(path),
        response.status,
        'invalid-response',
      );
    }
    if (
      single
        ? !result?.data || typeof result.data !== 'object' || Array.isArray(result.data)
        : !Array.isArray(result?.data)
    )
      throw new ProviderRequestError(
        endpointLabel(path),
        response.status,
        'invalid-response',
      );
    return result;
  }
  private async fixtureWindow(
    past: number,
    future: number,
    limit: number,
    scheduled = false,
    onPage?: (rows: Obj[], at: number) => Promise<void>,
  ) {
    const now = Date.now(),
      start = new Date(now - past * 86400000).toISOString().slice(0, 10),
      end = new Date(now + future * 86400000).toISOString().slice(0, 10);
    const rows: Obj[] = [];
    for (let page = 1; page <= limit; page++) {
      const result = await this.request(
        'fixtures',
        {
          include: scheduleInclude,
          'filter[starts_between]': start + ',' + end,
          page: String(page),
        },
        false,
        scheduled,
      );
      if (onPage) await onPage(result.data, Date.now());
      else rows.push(...result.data);
      if (!hasNextPage(result)) return rows;
    }
    // Never report a partial page scan as a complete live feed.
    throw new Error('Fixture pagination limit reached');
  }
  private async readLive(): Promise<LiveRead> {
    if (Date.now() >= this.liveRetryAt) {
      try {
        let data;
        try {
          data = await this.request(
            'livescores',
            { include: this.liveFields },
            false,
            true,
          );
        } catch (e) {
          if (
            !retryableParameters(e) ||
            this.liveFields === coreInclude ||
            (e instanceof ProviderRequestError && e.kind === 'no-live-data')
          )
            throw e;
          this.liveFields = coreInclude; // remember the accepted smaller request until restart
          data = await this.request('livescores', { include: coreInclude }, false, true);
        }
        this.liveSource = 'livescores';
        this.liveRetryAt = 0;
        this.liveFallbackReason = null;
        this.fallbackLane = null;
        this.fallbackDiscoveryAt = 0;
        return { rows: data.data as Obj[], complete: true };
      } catch (e) {
        if (!retryableParameters(e)) throw e;
        this.liveFallbackReason = publicProviderMessage(e);
        this.liveRetryAt = Date.now() + 300000;
      }
    }
    // The documented fixture endpoint can still provide authoritative scores and
    // statuses, even when the dedicated livescores endpoint rejects the request.
    // Seven UTC dates cover current five-day matches and adjacent time zones.
    this.liveSource = 'fixtures-fallback';
    const active = [...this.activeLive].filter((mid) => !this.pushed.has(mid));
    if (active.length && Date.now() < this.fallbackDiscoveryAt) {
      const mid = active[this.fallbackRound++ % active.length];
      try {
        const data = (
          await this.request(
            'fixtures/' + mid.slice(3),
            { include: scheduleInclude },
            true,
            true,
          )
        ).data as Obj;
        if (
          'sm-' + id(data.id) !== mid ||
          !id(data.localteam_id) ||
          !id(data.visitorteam_id)
        )
          throw new ProviderRequestError('fixture', 200, 'invalid-response');
        this.fallbackLane = 'fixture';
        return { rows: [data], complete: false };
      } catch (e) {
        // A removed or rejected individual fixture triggers a fresh full discovery.
        // Authentication, quota and transport errors still fail closed and back off.
        this.fallbackDiscoveryAt = 0;
        if (
          !(e instanceof ProviderRequestError && [400, 404, 422].includes(e.httpStatus))
        )
          throw e;
      }
    }
    const rows = await this.fixtureWindow(5, 1, 4, true);
    this.fallbackLane = 'discovery';
    this.fallbackDiscoveryAt = Date.now() + this.policy.discoveryMs;
    return {
      rows: rows.filter(
        (f) =>
          statusOf(f) === 'LIVE' ||
          this.activeLive.has('sm-' + id(f.id)) ||
          (statusOf(f) === 'UPCOMING' &&
            Math.abs((date(f.starting_at)?.getTime() ?? 0) - Date.now()) <= 86400000),
      ),
      complete: true,
    };
  }
  // The live request is independent of schedule synchronization and database imports.
  private async tickLive() {
    if (
      this.stopped ||
      this.busy ||
      Date.now() < Math.max(this.retryAfter, this.liveRetryAfter)
    )
      return;
    this.busy = true;
    const started = Date.now();
    try {
      const result = await this.readLive();
      const data = result.rows;
      const receivedAt = Date.now();
      this.lastFetchMs = receivedAt - started;
      const valid: Obj[] = data.filter(
        (f) =>
          id(f.id) &&
          id(f.localteam_id) &&
          id(f.visitorteam_id) &&
          !this.pushed.has('sm-' + id(f.id)),
      );
      if (result.complete)
        this.activeLive = new Set(
          valid.filter((f) => statusOf(f) === 'LIVE').map((f) => 'sm-' + id(f.id)),
        );
      else
        for (const f of valid) {
          const mid = 'sm-' + id(f.id);
          if (statusOf(f) === 'LIVE') this.activeLive.add(mid);
          else this.activeLive.delete(mid);
        }
      this.liveCount = this.pushed.size ? null : this.activeLive.size;
      const receivedIds = new Set(valid.map((f) => 'sm-' + id(f.id)));
      if (result.complete)
        for (const mid of this.signals.keys())
          if (!receivedIds.has(mid) && !this.owned(mid)) {
            this.signals.delete(mid);
            this.lastLiveHash.delete(mid);
            this.lastChange.delete(mid);
            this.detailQueue.add(mid);
          }
      await Promise.all(
        valid.map(async (f) => {
          const mid = 'sm-' + id(f.id),
            sig = this.signal(f);
          const changed = this.signals.get(mid) !== sig;
          if (changed) {
            this.signals.set(mid, sig);
            if (statusOf(f) === 'LIVE') this.dirty = true;
          }
          if (
            changed ||
            !this.lastLiveHash.has(mid) ||
            receivedAt - (this.lastChange.get(mid)?.at || 0) >= 30000
          )
            await this.distribute(f, receivedAt, undefined, true);
        }),
      );
      if (this.activeLive.size && (this.dirty || receivedAt - this.lastFull >= 30000))
        void this.refreshFull();
      this.lastSuccess = new Date(receivedAt).toISOString();
      this.lastError = null;
      this.liveFailures = 0;
      this.liveRetryAfter = 0;
    } catch (e) {
      this.lastError = publicProviderMessage(e);
      this.liveFailures++;
      // A bad provider response must not burn an entire quota every few seconds.
      this.liveRetryAfter =
        Date.now() +
        Math.min(
          120000,
          Math.max(this.interval, 15000) * 2 ** Math.min(3, this.liveFailures - 1),
        );
      this.logger.warn(this.lastError);
    } finally {
      this.busy = false;
    }
  }
  private signal(f: Obj) {
    const innings = arr(f.runs)
      .map((r) => [
        id(r.team_id),
        inning(r.inning),
        numeric(r.score),
        numeric(r.wickets),
        numeric(r.overs),
      ])
      .sort((a, b) => Number(a[1]) - Number(b[1]));
    return hash([
      f.status,
      bool(f.live),
      innings,
      f.note,
      f.rpc_target,
      f.elected,
      f.toss_won_team_id,
    ]);
  }
  private async detailFixture(mid: string, detailLane = false) {
    const path = 'fixtures/' + mid.slice(3);
    try {
      return (await this.request(path, { include }, true, false, detailLane)).data as Obj;
    } catch (e) {
      if (!retryableParameters(e)) throw e;
      return (await this.request(path, { include: cardInclude }, true, false, detailLane))
        .data as Obj;
    }
  }
  private async refreshFull() {
    if (
      this.detailBusy ||
      this.stopped ||
      Date.now() < this.retryAfter ||
      this.detailQuota() <= 0
    )
      return;
    const elapsed = Date.now() - this.lastFull;
    if (
      this.fullTimes.filter((t) => t > Date.now() - 3600000).length >= this.detailQuota()
    )
      return;
    if (
      elapsed < Math.min(30000, Math.ceil(3600000 / this.detailQuota())) &&
      (!this.dirty || elapsed < 1500)
    )
      return;
    this.detailBusy = true;
    this.dirty = false;
    const start = (this.lastFull = Date.now());
    try {
      let rows: Obj[] | undefined;
      if (this.liveSource === 'livescores' && Date.now() >= this.detailByFixtureUntil) {
        try {
          const fields = Date.now() < this.fallbackUntil ? cardInclude : include;
          try {
            rows = (await this.request('livescores', { include: fields })).data;
          } catch (e) {
            if (!retryableParameters(e) || fields === cardInclude) throw e;
            this.fallbackUntil = Date.now() + 300000;
            rows = (await this.request('livescores', { include: cardInclude })).data;
          }
        } catch (e) {
          if (!retryableParameters(e)) throw e;
          this.detailByFixtureUntil = Date.now() + 300000;
        }
      }
      if (!rows) {
        rows = [];
        const ids = [...this.activeLive].filter((mid) => !this.pushed.has(mid));
        // Round-robin one detail fixture per refresh keeps fallback load bounded.
        if (ids.length) {
          const mid = ids[this.detailRound++ % ids.length];
          rows.push(await this.detailFixture(mid, true));
          if (ids.length > 1) this.dirty = true;
        }
      }
      const at = Date.now();
      this.lastDetailMs = at - start;
      for (const f of rows) {
        const mid = 'sm-' + id(f.id);
        if (!this.activeLive.has(mid) || this.pushed.has(mid)) continue;
        if (!this.signals.has(mid) || this.signals.get(mid) !== this.signal(f)) {
          this.dirty = true;
          continue;
        }
        await this.distribute(f, at);
      }
      this.detailError = null;
    } catch (e) {
      this.dirty = true;
      this.detailError = publicProviderMessage(e) + '; detailed scorecard will retry.';
    } finally {
      this.detailBusy = false;
    }
  }
  async push(raw: unknown, receivedAt: number) {
    const data = pushSchema.safeParse(raw);
    if (!data.success || !this.pushed.has('sm-' + data.data.fixture.id))
      throw new BadRequestException('Invalid or unconfigured push fixture');
    if (this.pending >= 100) throw new ServiceUnavailableException('Retry after backlog');
    return {
      accepted: !!(await this.distribute(
        data.data.fixture,
        receivedAt,
        data.data.revision,
      )),
    };
  }
  private async distribute(
    f: Obj,
    receivedAt: number,
    revision?: number,
    summary = false,
  ) {
    const mid = 'sm-' + id(f.id),
      { teamA, teamB } = names(f),
      score = normalize({ ...f, batting: [], bowling: [], lineup: [] }, 0);
    score.sourceReceivedAt = receivedAt;
    // Only the authoritative headline and innings totals are sent on the low-latency lane.
    // Do not invent a sequence number or fabricate per-ball score totals.
    delete score.batters;
    delete score.bowlers;
    delete score.lineup;
    const now = new Date(receivedAt).toISOString();
    const packet: FastScoreSnapshot = {
      matchId: mid,
      receivedAt,
      match: {
        id: mid,
        name:
          [obj(f.league).name, f.round, f.type].filter(Boolean).join(' · ') ||
          teamA + ' vs ' + teamB,
        source: 'sportmonks',
        teamA,
        teamB,
        paused: false,
        repeat: false,
        startsAt: date(f.starting_at)?.toISOString() ?? null,
        completedAt: score.status === 'COMPLETE' ? now : null,
        providerState: score.providerStatus,
        lastSyncedAt: now,
        nextBallAt: now,
        score,
      },
    };
    const fingerprint = hash(f);
    const prev = this.lastChange.get(mid);
    if (
      !revision &&
      prev?.hash === fingerprint &&
      receivedAt - prev.at < 30000 &&
      this.lastLiveHash.get(mid) === fingerprint
    )
      return;
    if (revision) score.feedRevision = revision;
    const recent = arr(f.balls)
      .filter((b) => inning(b.scoreboard ?? b.inning ?? score.innings) === score.innings)
      .sort((a, b) => n(a.ball) - n(b.ball) || n(a.id) - n(b.id))
      .slice(-8);
    if (!summary) score.recentChips = recent.map((b) => classifyDelivery(b).chip);
    if (recent.length)
      score.commentary = delivery(f, recent.at(-1)!, score).score.commentary;
    try {
      const accepted = await this.fast.publish(packet);
      if (!accepted) return false;
      this.lastChange.set(mid, { hash: fingerprint, at: receivedAt });
      this.lastDispatchMs = Date.now() - receivedAt;
    } catch (e) {
      if (revision) throw new ServiceUnavailableException('Retry push');
      this.lastChange.delete(mid);
      this.logger.warn(
        'Fast score dispatch failed; durable REST fallback remains available',
      );
      this.lastDispatchMs = null;
    }
    if (!summary || this.activeLive.has(mid)) {
      this.detailLast.set(mid, receivedAt);
      this.detailQueue.delete(mid);
    }
    if (this.pending >= 100)
      this.persistenceError =
        'History backlog; live headlines continue, history will retry from later provider snapshots';
    // Durable events remain serialized per match, independently of the fast publication.
    if (summary) {
      if (this.pending < 100 && this.lastLiveHash.get(mid) !== fingerprint) {
        this.lastLiveHash.set(mid, fingerprint);
        void this.enqueue(f, false, receivedAt, () => this.lastLiveHash.delete(mid));
      }
      return true;
    }
    if (revision) {
      this.pushedAt.set(mid, receivedAt);
      this.lastSuccess = now;
      let failed = false;
      await this.enqueue({ ...f, __revision: revision }, true, receivedAt, () => {
        failed = true;
      });
      if (failed) throw new ServiceUnavailableException('Retry same revision');
      return true;
    }
    if (this.pending < 100 && this.lastLiveHash.get(mid) !== fingerprint) {
      this.lastLiveHash.set(mid, fingerprint);
      void this.enqueue(f, true, receivedAt, () => {
        if (this.lastLiveHash.get(mid) === fingerprint) this.lastLiveHash.delete(mid);
      });
    }
  }
  private enqueue(f: Obj, detail: boolean, receivedAt: number, onFailure?: () => void) {
    const mid = 'sm-' + id(f.id);
    const before = this.persisted.get(mid) || Promise.resolve();
    this.pending++;
    const next = before
      .catch(() => {})
      .then(() =>
        this.ingest(
          f,
          detail,
          receivedAt,
          this.pushed.has(mid) ? f.__revision : undefined,
        ),
      )
      .then(() => {
        this.persistenceError = null;
      })
      .catch((e) => {
        onFailure?.();
        this.persistenceError =
          'History write failed; retrying on subsequent provider snapshots';
        this.logger.warn(this.persistenceError);
      })
      .finally(() => {
        this.pending--;
        if (this.persisted.get(mid) === next) this.persisted.delete(mid);
      });
    this.persisted.set(mid, next);
    return next;
  }
  private async tickBackground() {
    if (
      this.stopped ||
      this.backgroundBusy ||
      Date.now() < this.retryAfter ||
      this.pending >= 80
    )
      return;
    this.backgroundBusy = true;
    try {
      if (isWorker() && this.detailQueue.size < 97)
        for (const id of await this.fast.takeCards()) this.requestDetail(id);
      // Fetch detail for selected historical/upcoming fixtures via the shared throttled queue.
      for (const mid of Array.from(this.detailQueue).slice(0, 3)) {
        this.detailQueue.delete(mid);
        if (this.owned(mid)) continue;
        this.detailLast.set(mid, Date.now());
        try {
          // Fetch scorecard independently so an unavailable ball feed cannot hide batting/bowling rows.
          const fixture = await this.request(
            'fixtures/' + mid.slice(3),
            { include: cardInclude },
            true,
          );
          const receivedAt = Date.now();
          if (!this.owned(mid)) await this.enqueue(fixture.data, true, receivedAt);
          try {
            const feed = await this.request(
              'fixtures/' + mid.slice(3),
              { include: 'balls.score' },
              true,
            );
            if (!this.owned(mid))
              await this.enqueue(
                { ...fixture.data, balls: feed.data.balls },
                true,
                receivedAt,
              );
          } catch (e) {
            if (this.retryAfter > Date.now()) throw e;
            this.logger.warn('Delivery detail unavailable; scoreboard retained');
          }
        } catch (e) {
          if (this.retryAfter > Date.now()) throw e;
          this.detailLast.set(mid, Date.now() - 270000);
          this.logger.warn('Fixture detail unavailable');
        }
      }
      if (
        Date.now() >= this.scheduleRetryAt &&
        (this.scheduleRetryAt > 0 ||
          Date.now() - this.lastSchedule >= this.scheduleInterval)
      ) {
        this.lastSchedule = Date.now();
        try {
          await this.fixtureWindow(
            Math.max(1, Math.min(90, Number(process.env.SPORTMONKS_PAST_DAYS) || 30)),
            Math.max(1, Math.min(90, Number(process.env.SPORTMONKS_FUTURE_DAYS) || 30)),
            10,
            false,
            async (rows, receivedAt) => {
              for (const fixture of rows) {
                if (!this.owned('sm-' + id(fixture.id)))
                  await this.enqueue(fixture, false, receivedAt);
              }
            },
          );
          this.lastScheduleSuccess = new Date().toISOString();
          this.lastBackgroundError = null;
          this.scheduleRetryAt = 0;
        } catch (e) {
          this.scheduleRetryAt = Date.now() + 60000;
          this.lastBackgroundError = 'Fixture schedule sync: ' + publicProviderMessage(e);
          this.logger.warn(this.lastBackgroundError);
        }
      }
    } catch {
      this.lastBackgroundError = 'Background fixture refresh unavailable';
    } finally {
      this.backgroundBusy = false;
    }
  }
  private async ingest(f: Obj, detail: boolean, receivedAt: number, revision?: number) {
    if (!id(f.id) || !id(f.localteam_id) || !id(f.visitorteam_id)) return;
    const mid = 'sm-' + id(f.id),
      { teamA, teamB } = names(f),
      now = new Date(receivedAt);
    await this.db.$transaction(
      async (tx) => {
        const initial = normalize(f, 0);
        await tx.match.upsert({
          where: { id: mid },
          create: {
            id: mid,
            name:
              [obj(f.league).name, f.round, f.type].filter(Boolean).join(' · ') ||
              teamA + ' vs ' + teamB,
            source: 'sportmonks',
            teamA,
            teamB,
            paused: false,
            repeat: false,
            startsAt: date(f.starting_at),
            score: JSON.parse(JSON.stringify(initial)),
            nextBallAt: now,
            providerState: initial.providerStatus,
            lastSyncedAt: now,
            completedAt: initial.status === 'COMPLETE' ? now : null,
          },
          update: {},
        });
        await lockMatch(tx, mid);
        const m = await tx.match.findUniqueOrThrow({ where: { id: mid } });
        let sequence = m.sequence;
        const old = m.score as unknown as Score,
          current = normalize(f, sequence);
        if (revision && old.feedRevision && old.feedRevision >= revision) return;
        if (!revision && (old.sourceReceivedAt || 0) > receivedAt) return;
        if (revision) current.feedRevision = revision;
        current.sourceReceivedAt = receivedAt;
        current.teamImages = { ...old.teamImages, ...current.teamImages };
        if (f.venue === undefined) current.venue = old.venue;
        // Schedule responses lack detailed player/ball arrays; preserve the previous detailed view.
        if (!detail && old.source === 'sportmonks') {
          current.inningsDetails = this.activeLive.has(mid)
            ? old.inningsDetails
            : old.inningsDetails?.filter(
                (d) =>
                  current.lineage?.some(
                    (r) =>
                      r.innings === d.innings &&
                      r.team === d.team &&
                      r.runs === d.runs &&
                      r.wickets === d.wickets &&
                      r.overs === d.overs,
                  ) || current.scoreAvailable === false,
              );
          current.detailState = current.inningsDetails?.length
            ? old.detailState || 'pending'
            : 'pending';
          current.detailMessage =
            current.detailState === 'pending' ? undefined : old.detailMessage;
          current.detailUpdatedAt = old.detailUpdatedAt;
          if (
            current.scoreAvailable === false &&
            old.scoreAvailable &&
            current.innings === old.innings &&
            (!current.batting || current.batting === old.batting)
          ) {
            current.scoreAvailable = old.scoreAvailable;
            current.runs = old.runs;
            current.wickets = old.wickets;
            current.legalBalls = old.legalBalls;
            current.batting = old.batting;
            current.bowling = old.bowling;
            current.innings = old.innings;
            current.lineage = old.lineage;
          }
          current.batters = old.batters;
          current.bowlers = old.bowlers;
          current.lineup = old.lineup;
          if (
            current.legalBalls === old.legalBalls &&
            current.innings === old.innings &&
            current.runs === old.runs &&
            current.wickets === old.wickets
          ) {
            current.extras = old.extras;
            current.extrasAvailable = old.extrasAvailable;
            current.lastOutcome = old.lastOutcome;
            current.commentary = old.commentary;
            current.recentChips = old.recentChips;
          }
          current.lastBatter = old.lastBatter;
          current.lastBowler = old.lastBowler;
          current.deliveryLabel = old.deliveryLabel;
          current.deliveryOutcome = old.deliveryOutcome;
        }
        let practiceRows: import('./practice-rules').ObservedDelivery[] | null = null;
        const practiceCorrections: string[] = [];
        if (detail) {
          const details = detailedScorecard(f, teamA, teamB);
          // Preserve the richer prior snapshot when only schedule/scoreboard data was fetched and the innings total is unchanged.
          current.inningsDetails = details.map((d) => {
            const prior = old.inningsDetails?.find(
              (p) =>
                p.key === d.key &&
                p.runs === d.runs &&
                p.wickets === d.wickets &&
                p.overs === d.overs,
            );
            if (
              prior &&
              d.ballCoverage !== 'complete' &&
              prior.overReports?.length &&
              !arr(f.balls).length
            )
              return {
                ...d,
                ballCoverage: prior.ballCoverage,
                recordedDeliveries: prior.recordedDeliveries,
                overReports: prior.overReports,
                partnerships: prior.partnerships,
                powerplays: prior.powerplays,
                reportCoverage: prior.reportCoverage,
                dots: prior.dots,
                fours: d.fours ?? prior.fours,
                sixes: d.sixes ?? prior.sixes,
                batters: d.batters.length
                  ? d.batters.map((p) => ({
                      ...p,
                      dots: prior.batters.find((b) => b.id === p.id)?.dots ?? null,
                    }))
                  : prior.batters,
                bowlers: d.bowlers.length
                  ? d.bowlers.map((p) => ({
                      ...p,
                      dots: prior.bowlers.find((b) => b.id === p.id)?.dots ?? null,
                      fours: prior.bowlers.find((b) => b.id === p.id)?.fours ?? null,
                      sixes: prior.bowlers.find((b) => b.id === p.id)?.sixes ?? null,
                    }))
                  : prior.bowlers,
              };
            return d;
          });
          const card = current.inningsDetails.find(
            (d) => d.innings === current.innings && d.team === current.batting,
          );
          if (card) {
            current.extras = card.extras ?? 0;
            current.extrasAvailable = card.extras !== null;
          }
          const hasRows = current.inningsDetails.some(
            (d) => d.batters.length || d.bowlers.length,
          );
          current.detailState = hasRows
            ? current.inningsDetails.every(
                (d) =>
                  d.batters.length && d.bowlers.length && d.ballCoverage === 'complete',
              )
              ? 'available'
              : 'partial'
            : 'unavailable';
          current.detailUpdatedAt = now.toISOString();
          current.detailMessage = hasRows
            ? undefined
            : 'The cricket provider returned no individual batting or bowling records for this fixture.';
          const known = await tx.providerDelivery.findMany({ where: { matchId: mid } }),
            seen = new Map(known.map((k) => [k.providerBallId, k]));
          const balls = arr(f.balls)
            .filter((b) => id(b.id))
            .sort(
              (a, b) =>
                inning(a.scoreboard ?? a.inning) - inning(b.scoreboard ?? b.inning) ||
                (numeric(a.ball) ?? 0) - (numeric(b.ball) ?? 0) ||
                (numeric(a.id) ?? 0) - (numeric(b.id) ?? 0),
            );
          const firstImport = known.length === 0;
          const latest = balls.at(-1);
          if (latest) {
            current.recentChips = balls
              .filter(
                (b) =>
                  inning(b.scoreboard ?? b.inning ?? current.innings) === current.innings,
              )
              .slice(-8)
              .map((b) => classifyDelivery(b).chip);
            const recent = delivery(f, latest, current).score;
            current.lastBatter = recent.lastBatter;
            current.lastBowler = recent.lastBowler;
            current.lastOutcome = recent.lastOutcome;
            current.commentary = recent.commentary;
            current.deliveryLabel = recent.deliveryLabel;
            current.deliveryOutcome = recent.deliveryOutcome;
          }
          if (f.balls !== undefined) {
            practiceRows = balls
              .filter(
                (b) =>
                  inning(b.scoreboard ?? b.inning ?? current.innings) ===
                    current.innings &&
                  !/retired|absent|penalty/i.test(String(obj(b.score).name || '')),
              )
              .map((b) => ({
                id: id(b.id),
                outcome: delivery(f, b, current).outcome,
                legal: classifyDelivery(b).legal,
              }));
          }
          for (const b of balls) {
            const key = id(b.id),
              normalized = delivery(f, b, current),
              previous = seen.get(key);
            if (previous?.fingerprint === normalized.fingerprint) continue;
            if (previous) practiceCorrections.push(key);
            sequence++;
            const kind = previous ? 'CORRECTION' : firstImport ? 'BACKFILL' : 'DELIVERY';
            const sc = { ...normalized.score, sequence, historical: kind !== 'DELIVERY' };
            const event = await tx.ballEvent.create({
              data: {
                matchId: mid,
                sequence,
                outcome: normalized.outcome,
                providerBallId: key,
                eventKind: kind,
                score: JSON.parse(JSON.stringify(sc)),
              },
            });
            await tx.providerDelivery.upsert({
              where: { matchId_providerBallId: { matchId: mid, providerBallId: key } },
              create: {
                matchId: mid,
                providerBallId: key,
                fingerprint: normalized.fingerprint,
                eventId: event.id,
              },
              update: { fingerprint: normalized.fingerprint, eventId: event.id },
            });
            if (kind === 'DELIVERY')
              await tx.eventOutbox.create({
                data: {
                  id: event.id,
                  matchId: mid,
                  sequence,
                  payload: JSON.parse(JSON.stringify(event)),
                },
              });
          }
        }
        current.sequence = sequence;
        if (
          practiceRows !== null ||
          current.innings !== old.innings ||
          (current.status === 'COMPLETE' && old.status !== 'COMPLETE')
        )
          await updatePractice(
            tx,
            mid,
            current,
            practiceRows,
            receivedAt,
            practiceCorrections,
          );
        await tx.match.update({
          where: { id: mid },
          data: {
            teamA,
            teamB,
            startsAt: date(f.starting_at),
            score: JSON.parse(JSON.stringify(current)),
            providerState: current.providerStatus,
            lastSyncedAt: now,
            sequence,
            completedAt: current.status === 'COMPLETE' ? m.completedAt || now : null,
          },
        });
      },
      { timeout: 30000 },
    );
  }
}
@Controller('cricket-data')
export class CricketDataController {
  constructor(private provider: SportmonksService) {}
  @Post('push') async push(
    @Headers('authorization') auth: string | undefined,
    @Body() body: unknown,
  ) {
    const at = Date.now(),
      secret = process.env.FEED_PUSH_SECRET || '';
    const supplied = Buffer.from(auth || ''),
      expected = Buffer.from('Bearer ' + secret);
    if (
      cricketMode() !== 'real' ||
      secret.length < 32 ||
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    )
      throw new UnauthorizedException();
    return this.provider.push(body, at);
  }
  @Get('status') status() {
    return this.provider.sharedStatus();
  }
}
