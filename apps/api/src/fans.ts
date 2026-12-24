import { practiceActive, type ObservedDelivery } from './practice-rules';
import { readPracticeWallet, decoratePractice } from './practice-wallet';
import { clampedDelta } from './points';
import { FileInterceptor } from '@nestjs/platform-express';
import { MAX_IMAGE_BYTES, storeRewardImage, rewardImageId } from './reward-image';
import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  Header,
  UseGuards,
  ConflictException,
  NotFoundException,
  BadRequestException,
  Param,
  Put,
  Query,
  Delete,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard, AuthRequest, Roles, userSelect } from './auth';
import { Db, lockMatch, lockUser } from './db';
import { OUTCOMES, BALL_INTERVAL, MAX_BALLS, initialScore } from './engine';
import type { Score } from '@krikbuzz/contracts';
import { Prisma } from '@prisma/client';
import { cricketMode, matchSource } from './data-mode';
import { randomUUID } from 'node:crypto';
import { parse, uniqueError } from './security';
@Controller('predictions')
@UseGuards(AuthGuard)
export class PredictionController {
  constructor(private db: Db) {}
  @Get() history(@Req() req: AuthRequest) {
    return this.db.prediction.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Get('wallet') async wallet(@Req() req: AuthRequest) {
    const userId = req.user.id;
    const now = new Date(),
      today = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
      ),
      week = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * 86400000);
    const [
      user,
      earned,
      daily,
      weekly,
      redeemed,
      prediction,
      bonus,
      history,
      correct,
      incorrect,
    ] = await this.db.$transaction([
      this.db.user.findUniqueOrThrow({ where: { id: userId }, select: { points: true } }),
      this.db.ledger.aggregate({
        where: { userId, delta: { gt: 0 } },
        _sum: { delta: true },
      }),
      this.db.ledger.aggregate({
        where: { userId, delta: { gt: 0 }, createdAt: { gte: today } },
        _sum: { delta: true },
      }),
      this.db.ledger.aggregate({
        where: { userId, delta: { gt: 0 }, createdAt: { gte: week } },
        _sum: { delta: true },
      }),
      this.db.redemption.aggregate({ where: { userId }, _sum: { cost: true } }),
      this.db.ledger.aggregate({
        where: { userId, kind: 'PREDICTION', delta: { gt: 0 } },
        _sum: { delta: true },
      }),
      this.db.ledger.aggregate({
        where: { userId, kind: 'BONUS', delta: { gt: 0 } },
        _sum: { delta: true },
      }),
      this.db.ledger.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.db.prediction.count({
        where: { userId, points: { gt: 0 }, actual: { not: 'VOID' } },
      }),
      this.db.prediction.count({
        where: { userId, points: { lte: 0 }, actual: { not: 'VOID' } },
      }),
    ]);
    return {
      available: user.points,
      lifetime: earned._sum.delta ?? 0,
      today: daily._sum.delta ?? 0,
      weekly: weekly._sum.delta ?? 0,
      redeemed: redeemed._sum.cost ?? 0,
      prediction: prediction._sum.delta ?? 0,
      bonus: bonus._sum.delta ?? 0,
      accuracy: correct + incorrect ? (100 * correct) / (correct + incorrect) : null,
      history,
    };
  }
  // Practice results are never applied to the redeemable wallet.
  private practiceWindow(
    m: {
      source: string;
      paused: boolean;
      completedAt: Date | null;
      score: unknown;
    } | null,
    c: {
      innings: number;
      key: string;
      deliveries: unknown;
      legalBalls: number;
      runs: number;
      wickets: number;
      updatedAt: Date;
    } | null,
  ) {
    if (
      cricketMode() !== 'real' ||
      !m ||
      m.source !== 'sportmonks' ||
      m.paused ||
      m.completedAt
    )
      return { open: false, reason: 'No running real match' };
    const score = m.score as Score;
    if (!practiceActive(score)) return { open: false, reason: 'Waiting for active play' };
    if (
      !c ||
      c.innings !== score.innings ||
      c.legalBalls !== score.legalBalls ||
      c.runs !== score.runs ||
      c.wickets !== score.wickets ||
      Date.now() - c.updatedAt.getTime() > 90000
    )
      return { open: false, reason: 'Waiting for the current delivery feed' };
    const rows = c.deliveries as ObservedDelivery[];
    return { open: true, reason: '', key: c.key, innings: c.innings, count: rows.length };
  }
  @Get('practice-summary')
  @Header('Cache-Control', 'private, no-store')
  async practiceSummary(@Req() req: AuthRequest, @Query('page') input = '1') {
    const page = parse(z.coerce.number().int().min(1).max(10000), input),
      pageSize = 30,
      userId = req.user.id;
    return this.db.$transaction(
      async (tx) => {
        const [total, rows, count] = await Promise.all([
          readPracticeWallet(tx, userId),
          tx.practicePrediction.findMany({
            where: { userId },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (page - 1) * pageSize,
            take: pageSize,
          }),
          tx.practicePrediction.count({ where: { userId } }),
        ]);
        const matches = await tx.match.findMany({
          where: { id: { in: [...new Set(rows.map((p) => p.matchId))] } },
          select: { id: true, name: true, teamA: true, teamB: true },
        });
        const titles = new Map(matches.map((m) => [m.id, m.teamA + ' vs ' + m.teamB]));
        return {
          wallet: total.wallet,
          rows: rows.map((p) => ({
            ...decoratePractice(p, total.applied),
            matchName: titles.get(p.matchId) || p.matchId,
          })),
          count,
          page,
          pageSize,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  @Get('practice/:matchId')
  @Header('Cache-Control', 'private, no-store')
  async practiceState(@Req() req: AuthRequest, @Param('matchId') matchId: string) {
    return this.db.$transaction(
      async (tx) => {
        const [m, c, rows, total] = await Promise.all([
          tx.match.findUnique({ where: { id: matchId } }),
          tx.practiceCursor.findUnique({ where: { matchId } }),
          tx.practicePrediction.findMany({
            where: { userId: req.user.id, matchId },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 30,
          }),
          readPracticeWallet(tx, req.user.id),
        ]);
        return {
          ...this.practiceWindow(m, c),
          rows: rows.map((p) => decoratePractice(p, total.applied)),
          points: total.wallet.available,
          wallet: total.wallet,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  @Post('practice/:matchId') async practicePick(
    @Req() req: AuthRequest,
    @Param('matchId') matchId: string,
    @Body() body: unknown,
  ) {
    const p = parse(
      z.object({
        key: z.string().regex(/^[a-f0-9]{64}$/),
        innings: z.number().int().positive(),
        count: z.number().int().nonnegative(),
        outcome: z.enum(OUTCOMES),
      }),
      body,
    );
    try {
      return await this.db.$transaction(async (tx) => {
        await lockMatch(tx, matchId);
        const m = await tx.match.findUnique({ where: { id: matchId } }),
          c = await tx.practiceCursor.findUnique({ where: { matchId } });
        // A successful previous confirmation can be retried, but not changed.
        const existing = await tx.practicePrediction.findUnique({
          where: {
            userId_matchId_innings_anchorCount: {
              userId: req.user.id,
              matchId,
              innings: p.innings,
              anchorCount: p.count,
            },
          },
        });
        if (existing) {
          if (existing.outcome !== p.outcome || existing.anchorKey !== p.key)
            throw new ConflictException('Prediction already locked');
          return existing;
        }
        const w = this.practiceWindow(m, c);
        if (!w.open || w.key !== p.key || w.innings !== p.innings || w.count !== p.count)
          throw new ConflictException(
            'Delivery changed. Pick again for the next opportunity.',
          );
        return tx.practicePrediction.create({
          data: {
            userId: req.user.id,
            matchId,
            innings: p.innings,
            anchorKey: p.key,
            anchorCount: p.count,
            outcome: p.outcome,
          },
        });
      });
    } catch (e) {
      uniqueError(e);
    }
  }
  @Get('overs') overHistory(@Req() req: AuthRequest) {
    return this.db.overPrediction.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Post('overs') async over(@Req() req: AuthRequest, @Body() body: unknown) {
    const p = parse(
      z.object({
        matchId: z.string(),
        sequence: z.number().int().positive(),
        outcome: z.enum(['UNDER_6', '6_TO_11', '12_PLUS']),
      }),
      body,
    );
    try {
      return await this.db.$transaction(async (tx) => {
        await lockMatch(tx, p.matchId);
        const m = await tx.match.findUnique({ where: { id: p.matchId } });
        if (!m) throw new NotFoundException();
        if (m.source !== 'demo' || cricketMode() !== 'demo')
          throw new ConflictException(
            'Real-match predictions require verified pre-delivery lock events.',
          );
        if (
          m.paused ||
          m.completedAt ||
          m.sequence + 1 !== p.sequence ||
          Date.now() >= m.nextBallAt.getTime() ||
          (m.startsAt && m.startsAt.getTime() > Date.now())
        )
          throw new ConflictException('Prediction window closed');
        const s = m.score as unknown as Score;
        let game = s.game,
          innings = s.innings,
          balls = s.legalBalls,
          deliveries = s.overDeliveries ?? balls % 6;
        if (s.status === 'COMPLETE') {
          game++;
          innings = 1;
          balls = 0;
          deliveries = 0;
        } else if (s.innings === 1 && (balls >= MAX_BALLS || s.wickets === 10)) {
          innings = 2;
          balls = 0;
          deliveries = 0;
        }
        if (balls % 6 !== 0 || deliveries !== 0)
          throw new ConflictException(
            'Over predictions open before the first delivery of an over',
          );
        return tx.overPrediction.create({
          data: {
            userId: req.user.id,
            matchId: m.id,
            game,
            innings,
            over: Math.floor(balls / 6) + 1,
            outcome: p.outcome,
          },
        });
      });
    } catch (e) {
      uniqueError(e);
    }
  }
  @Post() async predict(@Req() req: AuthRequest, @Body() body: unknown) {
    const p = parse(
      z.object({
        matchId: z.string().max(100),
        sequence: z.number().int().positive(),
        outcome: z.enum(OUTCOMES),
        ahead: z.union([z.literal(1), z.literal(3)]).default(1),
      }),
      body,
    );
    try {
      return await this.db.$transaction(async (tx) => {
        await lockMatch(tx, p.matchId);
        const m = await tx.match.findUnique({ where: { id: p.matchId } });
        if (!m) throw new NotFoundException('Match not found');
        if (m.source !== 'demo' || cricketMode() !== 'demo')
          throw new ConflictException(
            'Real-match predictions require verified pre-delivery lock events.',
          );
        if (
          m.paused ||
          m.completedAt ||
          (m.startsAt && m.startsAt.getTime() > Date.now()) ||
          m.sequence + p.ahead !== p.sequence ||
          Date.now() >= m.nextBallAt.getTime()
        )
          throw new ConflictException('Prediction window closed. Try the next delivery.');
        return tx.prediction.create({
          data: {
            matchId: p.matchId,
            sequence: p.sequence,
            outcome: p.outcome,
            userId: req.user.id,
          },
        });
      });
    } catch (e) {
      uniqueError(e);
    }
  }
}
@Controller('leaderboard')
export class LeaderboardController {
  constructor(private db: Db) {}
  @Get() async list(@Query('mode') mode = 'prediction') {
    const actions =
      mode === 'quiz'
        ? await this.db.fanAction.groupBy({
            by: ['userId'],
            where: { kind: 'quiz', value: 'correct' },
            _count: { _all: true },
            orderBy: { _count: { userId: 'desc' } },
            take: 100,
          })
        : null;
    if (actions) {
      const users = await this.db.user.findMany({
        where: {
          id: { in: actions.map((a) => a.userId) },
          role: 'FAN',
          suspended: false,
        },
        select: { id: true, name: true },
      });
      return actions.flatMap((a) => {
        const u = users.find((u) => u.id === a.userId);
        return u ? [{ ...u, points: a._count._all }] : [];
      });
    }
    const rows = await this.db.ledger.groupBy({
      by: ['userId'],
      where: { kind: 'PREDICTION' },
      _sum: { delta: true },
      orderBy: { _sum: { delta: 'desc' } },
      take: 100,
    });
    const users = await this.db.user.findMany({
      where: { id: { in: rows.map((a) => a.userId) }, role: 'FAN', suspended: false },
      select: { id: true, name: true },
    });
    return rows.flatMap((a) => {
      const u = users.find((u) => u.id === a.userId);
      return u ? [{ ...u, points: a._sum.delta || 0 }] : [];
    });
  }
}
@Controller('rewards')
export class RewardsController {
  constructor(private db: Db) {}
  @Get() list() {
    return this.db.reward.findMany({
      where: {
        active: true,
        ...(cricketMode() === 'real' ? { id: { not: { startsWith: 'demo-' } } } : {}),
      },
      orderBy: { cost: 'asc' },
    });
  }
  @Get('orders') @UseGuards(AuthGuard) orders(@Req() req: AuthRequest) {
    return this.db.redemption.findMany({
      where: { userId: req.user.id },
      include: { reward: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Get('ledger') @UseGuards(AuthGuard) ledger(@Req() req: AuthRequest) {
    return this.db.ledger.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Post('redeem') @UseGuards(AuthGuard) async redeem(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const p = parse(
      z.object({ rewardId: z.string().min(1).max(100), requestId: z.string().uuid() }),
      body,
    );
    return this.db.$transaction(async (tx) => {
      await lockUser(tx, req.user.id);
      const prior = await tx.redemption.findUnique({
        where: { userId_requestId: { userId: req.user.id, requestId: p.requestId } },
      });
      if (prior) {
        if (prior.rewardId !== p.rewardId)
          throw new ConflictException('Request ID already used');
        return prior;
      }
      await tx.$queryRaw`SELECT id FROM "Reward" WHERE id=${p.rewardId} FOR UPDATE`;
      const reward = await tx.reward.findUnique({ where: { id: p.rewardId } });
      if (
        !reward ||
        !reward.active ||
        (cricketMode() === 'real' && reward.id.startsWith('demo-'))
      )
        throw new NotFoundException('Reward unavailable');
      if (reward.stock < 1) throw new ConflictException('Out of stock');
      const u = await tx.user.findUniqueOrThrow({ where: { id: req.user.id } });
      if (u.points < reward.cost) throw new BadRequestException('Insufficient points');
      const order = await tx.redemption.create({
        data: {
          userId: u.id,
          rewardId: reward.id,
          cost: reward.cost,
          requestId: p.requestId,
        },
      });
      await tx.user.update({
        where: { id: u.id },
        data: { points: { decrement: reward.cost } },
      });
      await tx.reward.update({
        where: { id: reward.id },
        data: { stock: { decrement: 1 }, version: { increment: 1 } },
      });
      await tx.ledger.create({
        data: {
          userId: u.id,
          delta: -reward.cost,
          kind: 'REDEMPTION',
          reference: 'redemption:' + order.id,
        },
      });
      return order;
    });
  }
}
export const rewardSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500),
  cost: z.number().int().min(1).max(1000000),
  stock: z.number().int().min(0).max(100000),
  active: z.boolean(),
  category: z.string().trim().min(1).max(60).default('Cricket'),
  imageUrl: z
    .string()
    .trim()
    .max(2048)
    .refine(
      (v) =>
        !v ||
        !!rewardImageId(v) ||
        (/^https:\/\//i.test(v) && z.string().url().safeParse(v).success),
      'Choose an uploaded photo or an HTTPS image URL',
    )
    .default(''),
});
const updateRewardSchema = rewardSchema.extend({ version: z.number().int().min(0) });
const platformSchema = z.object({
  title: z.string().trim().min(2).max(100),
  message: z.string().trim().min(1).max(1500),
  active: z.boolean(),
});
@Controller('platform')
export class PlatformController {
  constructor(private db: Db) {}
  @Get('update') async update() {
    const row = await this.db.platformUpdate.findUnique({ where: { id: 'public' } });
    return row?.active ? row : { active: false, title: '', message: '', updatedAt: null };
  }
}
@Controller('admin')
@UseGuards(AuthGuard)
@Roles('ADMIN')
export class AdminController {
  constructor(private db: Db) {}
  @Get('overview') async overview(@Req() req: AuthRequest) {
    const [users, matches, predictions, rewards, orders] = await Promise.all([
      this.db.user.findMany({
        select: { ...userSelect, suspended: true },
        take: 100,
        orderBy: { createdAt: 'desc' },
      }),
      this.db.match.findMany({
        where: { source: matchSource() },
        select: {
          id: true,
          name: true,
          teamA: true,
          teamB: true,
          source: true,
          providerState: true,
          paused: true,
        },
        orderBy: { startsAt: 'desc' },
      }),
      this.db.prediction.count(),
      this.db.reward.findMany(),
      this.db.redemption.findMany({
        include: { reward: true, user: { select: { name: true, email: true } } },
        take: 100,
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return {
      users,
      matches,
      predictions,
      rewards,
      orders,
      viewer: req.user,
      mode: cricketMode(),
    };
  }
  @Get('audit') audit() {
    return this.db.audit.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
  }
  @Get('predictions') async predictions() {
    const [balls, overs] = await Promise.all([
      this.db.prediction.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
      this.db.overPrediction.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    ]);
    return [
      ...balls.map((p) => ({ ...p, market: 'ball' })),
      ...overs.map((p) => ({ ...p, market: 'over', sequence: p.over })),
    ]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 100);
  }
  @Put('predictions/:market/:id/void') async voidPrediction(
    @Param('market') market: string,
    @Param('id') id: string,
    @Req() req: AuthRequest,
  ) {
    if (!['ball', 'over'].includes(market))
      throw new BadRequestException('Unknown market');
    return this.db.$transaction(async (tx) => {
      const before =
        market === 'ball'
          ? await tx.prediction.findUnique({ where: { id } })
          : await tx.overPrediction.findUnique({ where: { id } });
      if (!before) throw new NotFoundException();
      await lockMatch(tx, before.matchId);
      const p =
        market === 'ball'
          ? await tx.prediction.findUniqueOrThrow({ where: { id } })
          : await tx.overPrediction.findUniqueOrThrow({ where: { id } });
      if (p.actual === 'VOID') return { ok: true };
      await lockUser(tx, p.userId);
      const balance = await tx.user.findUniqueOrThrow({
        where: { id: p.userId },
        select: { points: true },
      });
      const delta = clampedDelta(balance.points, -(p.points || 0));
      if (delta) {
        await tx.user.update({
          where: { id: p.userId },
          data: { points: { increment: delta } },
        });
        await tx.ledger.create({
          data: {
            userId: p.userId,
            kind: 'PREDICTION',
            reference: 'void:' + market + ':' + id,
            delta,
          },
        });
      }
      if (market === 'ball')
        await tx.prediction.update({
          where: { id },
          data: { actual: 'VOID', points: 0 },
        });
      else
        await tx.overPrediction.update({
          where: { id },
          data: { actual: 'VOID', points: 0 },
        });
      await tx.audit.create({
        data: {
          actorId: req.user.id,
          action: 'VOID_PREDICTION',
          target: market + ':' + id,
        },
      });
      return { ok: true };
    });
  }

  @Get('community') community() {
    return this.db.communityItem.findMany({
      where: {
        kind: {
          in: ['post', 'short', 'debate', 'comment', 'chat', 'local', 'club', 'poll'],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Delete('community/:id') async remove(
    @Param('id') id: string,
    @Req() req: AuthRequest,
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.communityItem.delete({ where: { id } });
      await tx.audit.create({
        data: { actorId: req.user.id, action: 'REMOVE_CONTENT', target: id },
      });
      return { ok: true };
    });
  }
  @Put('users/:id') async user(
    @Param('id') id: string,
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    if (id === req.user.id)
      throw new BadRequestException('Cannot suspend your own account');
    const p = parse(z.object({ suspended: z.boolean() }), body);
    return this.db.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id },
        data: p,
        select: { ...userSelect, suspended: true },
      });
      await tx.audit.create({
        data: {
          actorId: req.user.id,
          action: p.suspended ? 'SUSPEND' : 'RESTORE',
          target: id,
        },
      });
      return u;
    });
  }
  @Post('matches') async createMatch(@Req() req: AuthRequest, @Body() body: unknown) {
    if (cricketMode() !== 'demo')
      throw new BadRequestException('Real fixtures are managed by the cricket provider.');
    const p = parse(
      z.object({
        name: z.string().min(2).max(100),
        teamA: z.string().min(2).max(60),
        teamB: z.string().min(2).max(60),
        startsAt: z.string().datetime(),
      }),
      body,
    );
    if (p.teamA === p.teamB || Date.parse(p.startsAt) < Date.now())
      throw new BadRequestException('Choose distinct teams and a future start date');
    const id = randomUUID();
    return this.db.$transaction(async (tx) => {
      const m = await tx.match.create({
        data: {
          id,
          name: p.name,
          teamA: p.teamA,
          teamB: p.teamB,
          startsAt: new Date(p.startsAt),
          nextBallAt: new Date(p.startsAt),
          repeat: false,
          score: initialScore(id, p.teamA, p.teamB) as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.audit.create({
        data: { actorId: req.user.id, action: 'SCHEDULE_MATCH', target: id },
      });
      return m;
    });
  }
  @Put('matches/:id') async match(
    @Param('id') id: string,
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const { paused } = parse(z.object({ paused: z.boolean() }), body);
    return this.db.$transaction(async (tx) => {
      await lockMatch(tx, id);
      if (
        !(await tx.match.findFirst({ where: { id, source: 'demo' } })) ||
        cricketMode() !== 'demo'
      )
        throw new BadRequestException('Real fixtures cannot be simulated or paused.');
      const m = await tx.match.update({
        where: { id },
        data: { paused, nextBallAt: new Date(Date.now() + BALL_INTERVAL) },
      });
      await tx.audit.create({
        data: { actorId: req.user.id, action: paused ? 'PAUSE' : 'RESUME', target: id },
      });
      return m;
    });
  }
  private async validateRewardImage(tx: Prisma.TransactionClient, path: string) {
    const id = rewardImageId(path);
    if (id && !(await tx.rewardImage.findUnique({ where: { id }, select: { id: true } })))
      throw new BadRequestException('Uploaded photo not found. Choose the image again.');
  }
  @Post('reward-image')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0, parts: 2 },
    }),
  )
  async uploadRewardImage(@UploadedFile() file?: { buffer: Buffer }) {
    if (!file?.buffer) throw new BadRequestException('Choose an image');
    return storeRewardImage(this.db, file.buffer);
  }
  @Post('rewards') async create(@Req() req: AuthRequest, @Body() body: unknown) {
    const data = parse(rewardSchema, body);
    return this.db.$transaction(async (tx) => {
      await this.validateRewardImage(tx, data.imageUrl);
      const r = await tx.reward.create({ data });
      await tx.audit.create({
        data: { actorId: req.user.id, action: 'CREATE_REWARD', target: r.id },
      });
      return r;
    });
  }
  @Put('rewards/:id') async update(
    @Param('id') id: string,
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const { version, ...data } = parse(updateRewardSchema, body);
    return this.db.$transaction(async (tx) => {
      await this.validateRewardImage(tx, data.imageUrl);
      const result = await tx.reward.updateMany({
        where: { id, version },
        data: { ...data, version: { increment: 1 } },
      });
      if (!result.count) {
        if (!(await tx.reward.findUnique({ where: { id } })))
          throw new NotFoundException();
        throw new ConflictException(
          'Inventory changed since you opened this product. Reload the product and try again.',
        );
      }
      const r = await tx.reward.findUniqueOrThrow({ where: { id } });
      await tx.audit.create({
        data: { actorId: req.user.id, action: 'UPDATE_REWARD', target: r.id },
      });
      return r;
    });
  }
  @Get('platform-update') async platformUpdate() {
    return (
      (await this.db.platformUpdate.findUnique({ where: { id: 'public' } })) || {
        title: '',
        message: '',
        active: false,
        updatedAt: null,
      }
    );
  }
  @Put('platform-update') async savePlatformUpdate(
    @Body() body: unknown,
    @Req() req: AuthRequest,
  ) {
    const data = parse(platformSchema, body);
    return this.db.$transaction(async (tx) => {
      const r = await tx.platformUpdate.upsert({
        where: { id: 'public' },
        create: { id: 'public', ...data },
        update: data,
      });
      await tx.audit.create({
        data: {
          actorId: req.user.id,
          action: data.active ? 'PUBLISH_PLATFORM_UPDATE' : 'HIDE_PLATFORM_UPDATE',
          target: 'public',
        },
      });
      return r;
    });
  }
  @Put('orders/:id') async order(
    @Param('id') id: string,
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    parse(z.object({ status: z.literal('FULFILLED') }), body);
    return this.db.$transaction(async (tx) => {
      if (!(await tx.redemption.findUnique({ where: { id } })))
        throw new NotFoundException();
      const o = await tx.redemption.update({
        where: { id },
        data: { status: 'FULFILLED' },
      });
      await tx.audit.create({
        data: { actorId: req.user.id, action: 'FULFILL_ORDER', target: id },
      });
      return o;
    });
  }
}
