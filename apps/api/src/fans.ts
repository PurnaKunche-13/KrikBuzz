import { choicesSchema, rosterSchema, lockQuiz, removeItem } from './community-games';
import { checkBasicContent } from './community-moderation';
import {
  checkoutSchema,
  estimatedDeliveryDate,
  shipmentSchema,
  shipmentUpdate,
} from './delivery';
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
import { cricketMode, matchSource, visibleMatches } from './data-mode';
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
  @Get('wallet')
  @Header('Cache-Control', 'private, no-store')
  async wallet(@Req() req: AuthRequest) {
    return this.db.$transaction(
      async (tx) => (await readPracticeWallet(tx, req.user.id)).wallet,
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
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
        if (m.id === 'demo')
          throw new ConflictException(
            'Use the mandatory next-over prediction endpoint for demo',
          );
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
        if (m.id === 'demo')
          throw new ConflictException(
            'Use the mandatory next-over prediction endpoint for demo',
          );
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
    const rows = await this.db.practicePrediction.groupBy({
      by: ['userId'],
      where: { status: 'CORRECT' },
      _sum: { points: true },
      orderBy: { _sum: { points: 'desc' } },
      take: 100,
    });
    const users = await this.db.user.findMany({
      where: { id: { in: rows.map((a) => a.userId) }, role: 'FAN', suspended: false },
      select: { id: true, name: true },
    });
    return rows.flatMap((a) => {
      const u = users.find((u) => u.id === a.userId);
      return u ? [{ ...u, points: a._sum.points || 0 }] : [];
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
        id: { not: { startsWith: 'demo-' } },
      },
      orderBy: { cost: 'asc' },
    });
  }
  @Get('orders')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(AuthGuard)
  orders(@Req() req: AuthRequest) {
    return this.db.redemption.findMany({
      where: { userId: req.user.id },
      include: { reward: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Get('ledger') @UseGuards(AuthGuard) ledger(@Req() req: AuthRequest) {
    return this.db.ledger.findMany({
      where: { userId: req.user.id, kind: 'PRACTICE_REDEMPTION' },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Post('redeem')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(AuthGuard)
  async redeem(@Req() req: AuthRequest, @Body() body: unknown) {
    const p = parse(checkoutSchema, body);
    return this.db.$transaction(async (tx) => {
      await lockUser(tx, req.user.id);
      const prior = await tx.redemption.findUnique({
        where: { userId_requestId: { userId: req.user.id, requestId: p.requestId } },
        include: { reward: true },
      });
      if (prior) {
        if (prior.rewardId !== p.rewardId)
          throw new ConflictException('Request ID already used');
        return { ...prior, wallet: (await readPracticeWallet(tx, req.user.id)).wallet };
      }
      await tx.$queryRaw`SELECT id FROM "Reward" WHERE id=${p.rewardId} FOR UPDATE`;
      const reward = await tx.reward.findUnique({ where: { id: p.rewardId } });
      if (!reward || !reward.active || reward.id.startsWith('demo-'))
        throw new NotFoundException('Reward unavailable');
      if (reward.stock < 1) throw new ConflictException('Out of stock');
      if (reward.cost !== p.expectedCost)
        throw new ConflictException(
          'Product price changed. Close checkout, refresh the products and confirm again.',
        );
      const userId = req.user.id;
      const { wallet } = await readPracticeWallet(tx, userId);
      if (wallet.available < reward.cost)
        throw new BadRequestException('Insufficient practice points');
      const orderedAt = new Date();
      const order = await tx.redemption.create({
        data: {
          userId,
          rewardId: reward.id,
          cost: reward.cost,
          requestId: p.requestId,
          status: 'ORDER_PLACED',
          delivery: p.delivery,
          createdAt: orderedAt,
          updatedAt: orderedAt,
          estimatedDeliveryDate: estimatedDeliveryDate(orderedAt),
        },
        include: { reward: true },
      });
      await tx.reward.update({
        where: { id: reward.id },
        data: { stock: { decrement: 1 }, version: { increment: 1 } },
      });
      await tx.ledger.create({
        data: {
          userId,
          delta: -reward.cost,
          kind: 'PRACTICE_REDEMPTION',
          createdAt: orderedAt,
          reference: 'redemption:' + order.id,
        },
      });
      return { ...order, wallet: (await readPracticeWallet(tx, userId)).wallet };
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
  @Get('overview')
  @Header('Cache-Control', 'private, no-store')
  async overview(@Req() req: AuthRequest) {
    const [users, matches, predictions, rewards, orders] = await Promise.all([
      this.db.user.findMany({
        select: { ...userSelect, suspended: true },
        take: 100,
        orderBy: { createdAt: 'desc' },
      }),
      this.db.match.findMany({
        where: visibleMatches(),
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

  @Get('quiz') quizzes() {
    return this.db.quizQuestion.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Post('quiz') async publishQuiz(@Body() body: unknown) {
    const data = parse(
      z.object({
        q: z.string().trim().min(1).max(500),
        options: choicesSchema,
        correctOption: z.string().trim().max(128),
      }),
      body,
    );
    if (!data.options.includes(data.correctOption))
      throw new BadRequestException('Select a correct answer from the options');
    checkBasicContent(data.q + ' ' + data.options.join(' '));
    return this.db.$transaction(async (tx) => {
      await lockQuiz(tx);
      await tx.quizQuestion.updateMany({
        where: { active: true },
        data: { active: false },
      });
      return tx.quizQuestion.create({ data: { ...data, active: true } });
    });
  }
  @Put('quiz/:id/publish') async republishQuiz(@Param('id') id: string) {
    return this.db.$transaction(async (tx) => {
      await lockQuiz(tx);
      const q = await tx.quizQuestion.findUnique({ where: { id } });
      if (!q || q.deletedAt) throw new NotFoundException();
      await tx.quizQuestion.updateMany({
        where: { active: true },
        data: { active: false },
      });
      return tx.quizQuestion.update({ where: { id }, data: { active: true } });
    });
  }
  @Delete('quiz/:id') async deleteQuiz(@Param('id') id: string) {
    return this.db.$transaction(async (tx) => {
      await lockQuiz(tx);
      await tx.quizQuestion.update({
        where: { id },
        data: { active: false, deletedAt: new Date() },
      });
      return { ok: true };
    });
  }
  @Get('rosters') rosters() {
    return this.db.dreamRoster.findMany({ orderBy: { teamName: 'asc' } });
  }
  @Post('rosters') saveRoster(@Body() body: unknown) {
    const p = parse(rosterSchema, body);
    const competition =
      p.category === 'NATIONAL'
        ? 'International'
        : p.category === 'IPL'
          ? 'IPL'
          : p.competition;
    return this.db.dreamRoster.upsert({
      where: {
        category_competition_teamName: {
          category: p.category,
          competition,
          teamName: p.teamName,
        },
      },
      create: { ...p, competition },
      update: { players: p.players },
    });
  }
  @Delete('rosters/:id') async deleteRoster(@Param('id') id: string) {
    await this.db.dreamRoster.delete({ where: { id } });
    return { ok: true };
  }

  @Get('community') async community() {
    const kinds = ['post', 'short', 'debate', 'comment', 'chat', 'local', 'club', 'poll'];
    const [pending, recent] = await Promise.all([
      this.db.communityItem.findMany({
        where: { kind: { in: kinds }, moderationStatus: 'PENDING' },
        orderBy: { createdAt: 'asc' },
        take: 100,
      }),
      this.db.communityItem.findMany({
        where: { kind: { in: kinds }, moderationStatus: { not: 'PENDING' } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);
    return [...pending, ...recent];
  }
  @Put('community/:id/moderation') async reviewCommunity(
    @Param('id') id: string,
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const { status } = parse(
      z.object({ status: z.enum(['APPROVED', 'REJECTED']) }),
      body,
    );
    return this.db.$transaction(async (tx) => {
      const result = await tx.communityItem.updateMany({
        where: {
          id,
          moderationStatus: 'PENDING',
          ...(status === 'APPROVED' ? { kind: { not: 'club' } } : {}),
        },
        data: { moderationStatus: status },
      });
      if (!result.count) throw new ConflictException('Post is no longer awaiting review');
      await tx.audit.create({
        data: { actorId: req.user.id, action: 'COMMUNITY_' + status, target: id },
      });
      return { ok: true };
    });
  }
  @Delete('community/:id') async remove(
    @Param('id') id: string,
    @Req() req: AuthRequest,
  ) {
    return this.db.$transaction(async (tx) => {
      await removeItem(tx, id);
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
    if (id === 'demo')
      throw new BadRequestException('The evaluator demo cannot be paused');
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
  @Put('orders/:id')
  @Header('Cache-Control', 'private, no-store')
  async order(@Param('id') id: string, @Req() req: AuthRequest, @Body() body: unknown) {
    const input = parse(shipmentSchema, body);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Redemption" WHERE id=${id} FOR UPDATE`;
      const current = await tx.redemption.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Order not found');
      const data = shipmentUpdate(current, input, new Date());
      const order = await tx.redemption.update({
        where: { id },
        data,
        include: { reward: true, user: { select: { name: true, email: true } } },
      });
      await tx.audit.create({
        data: {
          actorId: req.user.id,
          action: 'ORDER_' + input.status,
          target: id,
        },
      });
      return order;
    });
  }
}
