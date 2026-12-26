import { NativeHub } from './native-hub';
import { bucketFor, bucketPoints, wireBall } from './contract-rules';
import { settleDelivery } from './settlement';
import { clampedDelta, WRONG_PREDICTION_PENALTY } from './points';
import { isApi, isWorker, PublicReads } from './runtime';
import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
  Controller,
  Get,
  Param,
  Query,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import Redis from 'ioredis';
import { Db, lockMatch, lockUser } from './db';
import { FastScoreService, scoreChannel } from './fast-score';
import { SportmonksService } from './sportmonks';
import { correctStoredStatus } from './provider-status';
import { cricketMode, matchSource, sourceFor, visibleMatches } from './data-mode';
import { AuthService } from './auth';
import { Prisma } from '@prisma/client';
import {
  advance,
  drawOutcome,
  initialScore,
  BALL_INTERVAL,
  overOutcome,
  MAX_BALLS,
} from './engine';
import type { Outcome, Score } from '@krikbuzz/contracts';
const channel = 'krikbuzz:ball';
const communityChannel = 'krikbuzz:community';
const contractChannel = 'krikbuzz:contract';
const origins = (process.env.WEB_ORIGINS || 'http://localhost:3000')
  .split(',')
  .map((s) => s.trim());
@WebSocketGateway({ maxHttpBufferSize: 32768, cors: { origin: origins } })
export class LiveGateway {
  @WebSocketServer() server!: Server;
  constructor(
    private db: Db,
    private auth: AuthService,
    private fast: FastScoreService,
  ) {}
  @SubscribeMessage('score-list') async listLive(@ConnectedSocket() socket: Socket) {
    await socket.join('score-list');
    return { ok: true };
  }
  @SubscribeMessage('leave-score-list') async leaveList(
    @ConnectedSocket() socket: Socket,
  ) {
    await socket.leave('score-list');
  }
  private reads = new PublicReads();
  @SubscribeMessage('clock') clock() {
    return Date.now();
  }
  @SubscribeMessage('watch') async watch(
    @ConnectedSocket() socket: Socket,
    @MessageBody() data: unknown,
  ) {
    if (Date.now() - (socket.data.lastWatch || 0) < 500)
      return { error: 'Too many watch requests' };
    socket.data.lastWatch = Date.now();
    if (!data || typeof data !== 'object' || typeof (data as any).matchId !== 'string')
      return { error: 'Invalid match' };
    const id = (data as any).matchId as string;
    if (!id || id.length > 100) return { error: 'Invalid match' };
    const cached =
      matchSource() === 'sportmonks'
        ? await this.reads.read('latest:' + id, 40, () => this.fast.latest(id))
        : null;
    if (
      !cached &&
      !(await this.reads.read('valid:' + id, 2000, async () =>
        this.db.match.findFirst({
          where: { id, source: sourceFor(id) },
          select: { id: true },
        }),
      ))
    )
      return { error: 'Unknown match' };
    for (const room of socket.rooms)
      if (room.startsWith('match:')) await socket.leave(room);
    await socket.join('match:' + id);
    return {
      ok: true,
      snapshot:
        matchSource() === 'sportmonks'
          ? await this.reads.read('joined:' + id, 1, () => this.fast.latest(id))
          : null,
    };
  }
  @SubscribeMessage('watch-chat') async chat(
    @ConnectedSocket() socket: Socket,
    @MessageBody() data: { room: string; token: string },
  ) {
    try {
      const user = await this.auth.authenticate('Bearer ' + data.token);
      const id = data.room || 'global';
      if (typeof id !== 'string' || id.length > 100) return { error: 'Invalid room' };
      if (id !== 'global') {
        const room = await this.db.communityItem.findUnique({ where: { id } });
        if (
          !room ||
          room.moderationStatus !== 'APPROVED' ||
          !['room', 'club'].includes(room.kind)
        )
          return { error: 'Unknown room' };
        if (
          room.ownerId !== user.id &&
          !(await this.db.fanAction.findUnique({
            where: { userId_kind_target: { userId: user.id, kind: 'join', target: id } },
          }))
        )
          return { error: 'Join required' };
      }
      for (const room of socket.rooms)
        if (room.startsWith('chat:')) await socket.leave(room);
      await socket.join('chat:' + id);
      return { ok: true };
    } catch {
      return { error: 'Unauthorized' };
    }
  }
  chatChanged(room: string) {
    this.server?.to('chat:' + room).emit('chat-changed');
  }
  scoreChanged(packet: any) {
    this.server
      ?.to('match:' + packet.matchId)
      .to('score-list')
      .emit('score-update', packet);
  }
  broadcast(event: any) {
    this.server?.to('match:' + event.matchId).emit('ball', event);
  }
}
@Injectable()
export class LiveService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  private settlementTimer?: NodeJS.Timeout;
  private settling = false;
  private publishing = false;
  private publicationTimer?: NodeJS.Timeout;
  private log = new Logger(LiveService.name);
  private pub = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  });
  private sub = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
    maxRetriesPerRequest: 1,
  });
  constructor(
    private db: Db,
    private gateway: LiveGateway,
    private native: NativeHub,
  ) {}
  async onModuleInit() {
    this.pub.on('error', (e) => this.log.warn(e.message));
    this.sub.on('error', (e) => this.log.warn(e.message));
    this.sub.on('message', (topic, message) => {
      try {
        if (topic === contractChannel) {
          const p = JSON.parse(message);
          this.native.message(p.matchId, p.message);
          this.gateway.server?.to('match:' + p.matchId).emit('match-message', p.message);
        } else if (topic === communityChannel) this.gateway.chatChanged(message);
        else if (topic === scoreChannel) {
          if (cricketMode() === 'real') this.gateway.scoreChanged(JSON.parse(message));
        } else {
          const event = JSON.parse(message);
          this.native.broadcast(event);
          this.gateway.broadcast(event);
        }
      } catch (e) {
        this.log.warn(String(e));
      }
    });
    if (!isWorker())
      await this.sub.subscribe(channel, communityChannel, scoreChannel, contractChannel);
    // Seed the evaluator match in all modes, including API-only replicas.
    for (const [id, name, a, b] of [
      ['demo', 'Always-live demo (simulation)', 'Mumbai Mariners', 'Chennai Kingsmen'],
      ...(cricketMode() === 'demo' && process.env.KB_EXTRA_SIMULATORS === 'true'
        ? [
            ['demo-1', 'Metro Cup', 'Mumbai Mariners', 'Chennai Kingsmen'],
            ['demo-2', 'Coastal Cup', 'Vizag Waves', 'Kochi Falcons'],
          ]
        : []),
    ]) {
      await this.db.match.upsert({
        where: { id },
        update:
          id === 'demo'
            ? { paused: false, repeat: true, completedAt: null, startsAt: null }
            : {},
        create: {
          id,
          name,
          teamA: a,
          teamB: b,
          source: 'demo',
          score: initialScore(id, a, b) as unknown as Prisma.InputJsonValue,
          nextBallAt: new Date(Date.now() + (id === 'demo' ? 2000 : BALL_INTERVAL)),
        },
      });
    }
    if (isApi()) return;
    this.timer = setInterval(() => void this.tick(), 200);
    this.settlementTimer = setInterval(() => void this.settlePending(), 1000);
    this.publicationTimer = setInterval(() => void this.flushOutbox(), 450);
  }
  async publishMatch(matchId: string, message: any) {
    try {
      await this.pub.publish(contractChannel, JSON.stringify({ matchId, message }));
    } catch {
      this.native.message(matchId, message);
      this.gateway.server?.to('match:' + matchId).emit('match-message', message);
    }
  }
  async publishChat(room: string) {
    try {
      await this.pub.publish(communityChannel, room);
    } catch {
      this.gateway.chatChanged(room);
    }
  }
  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.settlementTimer) clearInterval(this.settlementTimer);
    if (this.publicationTimer) clearInterval(this.publicationTimer);
    while (this.running || this.settling || this.publishing)
      await new Promise((r) => setTimeout(r, 50));
    this.pub.disconnect();
    this.sub.disconnect();
  }
  async deliverDemo(id: string, force = false, actorId?: string) {
    if (id !== 'demo') return null;
    const committed = await this.db.$transaction(
      async (tx) => {
        await lockMatch(tx, id);
        const m = await tx.match.findUniqueOrThrow({ where: { id: id } });
        if (
          m.source !== 'demo' ||
          m.paused ||
          m.completedAt ||
          (m.startsAt && m.startsAt.getTime() > Date.now()) ||
          (!force && m.nextBallAt.getTime() > Date.now())
        )
          return null;
        const drawn = drawOutcome(),
          outcome = (m.score as unknown as Score).freeHit && drawn === 'WICKET' ? 'DOT' : drawn,
          next = new Date(m.id === 'demo' && !force ? Math.max(m.nextBallAt.getTime() + 2000, Date.now() + 1000) : Date.now() + (m.id === 'demo' ? 2000 : BALL_INTERVAL));
        const score = {
          ...advance(
            { ...(m.score as unknown as Score), sequence: m.sequence },
            outcome,
            m.teamA,
            m.teamB,
          ),
          nextBallAt: next.toISOString(),
        };
        const event = await tx.ballEvent.create({
          data: {
            matchId: m.id,
            sequence: score.sequence,
            outcome,
            score: score as unknown as Prisma.InputJsonValue,
          },
        });
        if (id !== 'demo') {
          await settleDelivery(tx, m.id, score.sequence, outcome);
          // A third-delivery prediction must not carry into another innings or game.
          if (
            score.status === 'COMPLETE' ||
            score.legalBalls >= MAX_BALLS ||
            score.wickets >= 10
          ) {
            await tx.prediction.updateMany({
              where: { matchId: m.id, sequence: { gt: score.sequence }, points: null },
              data: { actual: 'VOID', points: 0 },
            });
          }
          if (score.completedOver) {
            const o = score.completedOver,
              actual = overOutcome(o.runs);
            const pendingOver = await tx.overPrediction.findMany({
              where: {
                matchId: m.id,
                game: o.game,
                innings: o.innings,
                over: o.over,
                points: null,
              },
              orderBy: { userId: 'asc' },
            });
            for (const p of pendingOver) {
              await lockUser(tx, p.userId);
              const user = await tx.user.findUniqueOrThrow({
                where: { id: p.userId },
                select: { points: true },
              });
              const delta = clampedDelta(
                user.points,
                p.outcome === actual ? 40 : -WRONG_PREDICTION_PENALTY,
              );
              await tx.overPrediction.update({
                where: { id: p.id },
                data: { actual, points: delta },
              });
              await tx.ledger.create({
                data: {
                  userId: p.userId,
                  kind: 'PREDICTION',
                  reference: 'over:' + p.id,
                  delta,
                },
              });
              await tx.user.update({
                where: { id: p.userId },
                data: { points: { increment: delta } },
              });
            }
          }
        }
        await tx.eventOutbox.create({
          data: {
            id: event.id,
            matchId: m.id,
            sequence: event.sequence,
            payload: JSON.parse(JSON.stringify(event)),
          },
        });
        await tx.match.update({
          where: { id: m.id },
          data: {
            sequence: score.sequence,
            score: score as unknown as Prisma.InputJsonValue,
            nextBallAt: next,
            ...(!m.repeat && score.status === 'COMPLETE'
              ? { completedAt: new Date() }
              : {}),
          },
        });
        if (actorId)
          await tx.audit.create({
            data: { actorId, action: 'SIMULATE_BALL', target: m.id },
          });
        return event;
      },
      { timeout: 15000 },
    );
    if (committed) void this.flushOutbox();
    return committed;
  }
  // Durable outbox processing. Nothing in this path blocks the score commit or broadcast.
  async settlePending() {
    if (this.settling) return;
    this.settling = true;
    try {
      const pending = await this.db.eventOutbox.findMany({
        where: { settledAt: null, matchId: 'demo' },
        orderBy: { createdAt: 'asc' },
        take: 10,
      });
      for (const item of pending) {
        const score = (item.payload as any).score as Score;
        const o = score?.completedOver;
        if (!o) {
          await this.db.eventOutbox.updateMany({where: {id: item.id, settledAt: null}, data: {settledAt: new Date()}});
          continue;
        }
        await this.db.$transaction(async (tx) => {
          // Conditional writes make a repeated or concurrent settlement harmless.
          if (o) {
            const actual = bucketFor(o.runs);
            for (const bucket of ['0-5', '6-10', '11+'])
              await tx.matchOverPick.updateMany({
                where: {
                  matchId: item.matchId,
                  game: o.game,
                  innings: o.innings,
                  over: o.over,
                  bucket,
                  points: null,
                },
                data: { actual, points: bucketPoints(bucket, actual) },
              });
            if (
              score.status === 'COMPLETE' ||
              score.legalBalls >= MAX_BALLS ||
              score.wickets >= 10
            )
              await tx.matchOverPick.updateMany({
                where: {
                  matchId: item.matchId,
                  game: o.game,
                  innings: o.innings,
                  over: { gt: o.over },
                  points: null,
                },
                data: { actual: 'VOID', points: 0 },
              });
          }
          await tx.eventOutbox.update({
            where: { id: item.id },
            data: { settledAt: new Date() },
          });
        });
        if (o)
          await this.publishMatch(item.matchId, {
            type: 'leaderboard_updated',
            seq: item.sequence,
          });
      }
    } catch (e) {
      this.log.warn('Settlement retry: ' + String(e));
    } finally {
      this.settling = false;
    }
  }
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const due = await this.db.match.findMany({
        where: {
          source: 'demo',
          paused: false,
          completedAt: null,
          ...(cricketMode() === 'real' || process.env.KB_EXTRA_SIMULATORS !== 'true'
            ? { id: 'demo' }
            : {}),
          nextBallAt: { lte: new Date() },
          OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }],
        },
        select: { id: true },
      });
      for (const match of due) {
        await this.deliverDemo(match.id);
      }
    } catch (e) {
      this.log.error(String(e));
    } finally {
      this.running = false;
    }
  }
  async flushOutbox() {
    if (this.publishing) return;
    this.publishing = true;
    try {
      const unsent = await this.db.eventOutbox.findMany({
        where: {
          publishedAt: null,
          matchId: 'demo',
        },
        orderBy: { createdAt: 'asc' },
        take: 100,
      });
      for (const item of unsent) {
        try {
          await this.pub.publish(channel, JSON.stringify(item.payload));
          await this.db.eventOutbox.update({
            where: { id: item.id },
            data: { publishedAt: new Date() },
          });
        } catch (e) {
          this.native.broadcast(item.payload);
          this.gateway.broadcast(item.payload);
          this.log.warn('Outbox publish deferred');
          break;
        }
      }
    } catch (e) {
      this.log.error(String(e));
    } finally {
      this.publishing = false;
    }
  }
}
@Controller('matches')
export class MatchController {
  constructor(
    private db: Db,
    private provider: SportmonksService,
    private fast: FastScoreService,
  ) {}
  private listing?: { expires: number; rows: Promise<unknown> };
  @Get() list(@Query('compact') compact?: string) {
    const fetchRows = () =>
      this.db.match
        .findMany({
          where: { id: 'demo', source: 'demo' },
          orderBy: [{ completedAt: 'desc' }, { startsAt: 'asc' }],
        })
        .then((rows) => rows.map(correctStoredStatus));
    if (compact !== '1') return fetchRows();
    if (this.listing && this.listing.expires > Date.now()) return this.listing.rows;
    const rows = fetchRows().then((ms) =>
      ms.map((m) => {
        const { inningsDetails, batters, bowlers, lineup, ...score } =
          m.score as unknown as Score;
        return { ...m, score };
      }),
    );
    this.listing = { expires: Date.now() + 1000, rows };
    return rows;
  }
  @Get('schedule') async schedule() {
    const matches = await this.db.match.findMany({
      where: { id: 'demo', source: 'demo' },
      orderBy: { startsAt: 'asc' },
    });
    const completed =
      cricketMode() === 'demo'
        ? await this.db.ballEvent.findMany({
            where: {
              match: { source: 'demo' },
              score: { path: ['status'], equals: 'COMPLETE' },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
          })
        : [];
    return { matches: matches.map(correctStoredStatus), completed };
  }
  private reads = new PublicReads();
  // Fast Redis snapshot for reconnecting browsers. No extra cricket API calls.
  @Get(':id/headline') async headline(@Param('id') id: string) {
    if (matchSource() !== 'sportmonks' || !/^sm-\d+$/.test(id)) return { snapshot: null };
    return this.reads.read('headline:' + id, 500, async () => ({
      snapshot: await this.fast.latest(id),
    }));
  }
  @Get(':id') async one(@Param('id') id: string) {
    return this.reads.read('card:' + id, 400, async () => {
      const m = await this.db.match.findFirst({
        where: { id, source: sourceFor(id) },
      });
      if (!m) throw new NotFoundException('Match not found');
      if (id !== 'demo' && cricketMode() === 'real') this.provider.requestDetail(id);
      return correctStoredStatus(m);
    });
  }
  @Get(':id/balls') async balls(@Param('id') id: string, @Query('since') since = '0') {
    const n = Number(since);
    if (!/^\d+$/.test(since) || !Number.isSafeInteger(n))
      throw new BadRequestException('Invalid cursor');
    const match = await this.db.match.findFirst({
      where: { id, source: sourceFor(id) },
      select: { sequence: true },
    });
    if (!match) throw new NotFoundException('Match not found');
    const rows = [];
    let cursor = n;
    do {
      const page = await this.db.ballEvent.findMany({
        where: { matchId: id, sequence: { gt: cursor, lte: match.sequence } },
        orderBy: { sequence: 'asc' },
        take: 500,
      });
      rows.push(...page.map(wireBall));
      if (page.length < 500) break;
      cursor = page.at(-1)!.sequence;
    } while (true);
    return { balls: rows };
  }
  @Get(':id/events') async events(
    @Param('id') id: string,
    @Query('after') after = '0',
    @Query('tail') tail?: string,
  ) {
    const n = Number(after);
    if (!Number.isSafeInteger(n) || n < 0)
      throw new BadRequestException('Invalid cursor');
    return this.reads.read(JSON.stringify([id, n, tail === '1']), 300, async () => {
      if (
        !(await this.db.match.findFirst({
          where: { id, source: sourceFor(id) },
          select: { id: true },
        }))
      )
        throw new NotFoundException('Match not found');
      if (tail === '1') {
        const data = await this.db.ballEvent.findMany({
          where: { matchId: id },
          orderBy: { sequence: 'desc' },
          take: 30,
        });
        return data.reverse();
      }
      return this.db.ballEvent.findMany({
        where: { matchId: id, sequence: { gt: n } },
        orderBy: { sequence: 'asc' },
        take: 200,
      });
    });
  }
}
