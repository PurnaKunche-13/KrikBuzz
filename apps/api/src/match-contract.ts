import { cricketMode, visibleMatch } from './data-mode';
import { correctStoredStatus } from './provider-status';
import { FRESH_MS, isFreshLive } from '@krikbuzz/contracts/match-selection';
import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Req,
  UseGuards,
  ConflictException,
  NotFoundException,
  HttpException,
  ForbiddenException,
} from '@nestjs/common';
import { z } from 'zod';
import { Db, lockMatch, lockUser } from './db';
import type { Prisma } from '@prisma/client';
import { AuthGuard, AuthRequest, Roles } from './auth';
import { LiveService } from './live';
import { buckets, nextOver, upcomingOver } from './contract-rules';
import { groundedAnswer, moderateMatchChat, inningsHighlights } from './contract-ai';
import { parse, uniqueError } from './security';
import { PublicReads } from './runtime';
import { MAX_BALLS } from './engine';
import type { MatchView, Score } from '@krikbuzz/contracts';
@Controller('matches')
export class MatchContractController {
  constructor(
    private db: Db,
    private live: LiveService,
  ) {}
  private async match(id: string) {
    const m = await this.db.match.findUnique({ where: { id } });
    if (!m || !visibleMatch(m)) throw new NotFoundException('Match not found');
    return m;
  }
  private async liveRealAvailable(db: Pick<Prisma.TransactionClient, 'match'>) {
    if (cricketMode() === 'demo') return false;
    const rows = await db.match.findMany({
      where: {
        source: 'sportmonks',
        lastSyncedAt: { gte: new Date(Date.now() - FRESH_MS) },
        paused: false,
        completedAt: null,
      },
    });
    return rows.some((row) =>
      isFreshLive(correctStoredStatus(row) as unknown as MatchView),
    );
  }
  private readonly availability = new PublicReads();
  private readonly publicRankings = new PublicReads();
  @Get(':id/predictions') @UseGuards(AuthGuard) async picks(
    @Param('id') id: string,
    @Req() req: AuthRequest,
  ) {
    const m = await this.match(id);
    const target = upcomingOver(m.score as unknown as Score);
    return {
      market: {
        ...target,
        open:
          m.source === 'demo' &&
          !m.paused &&
          !m.completedAt &&
          (!m.startsAt || m.startsAt.getTime() <= Date.now()) &&
          m.nextBallAt.getTime() > Date.now() &&
          target.open &&
          !(await this.availability.read('real-live', 1000, () =>
            this.liveRealAvailable(this.db),
          )),
        deadline: m.nextBallAt,
      },
      predictions: await this.db.matchOverPick.findMany({
        where: { matchId: id, userId: req.user.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    };
  }
  @Post(':id/predictions') @UseGuards(AuthGuard) async predict(
    @Param('id') id: string,
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const p = parse(
      z.object({
        game: z.number().int().positive().optional(),
        innings: z.number().int().min(1).max(4),
        over: z.number().int().min(0).max(500),
        bucket: z.enum(buckets),
      }),
      body,
    );
    try {
      return await this.db.$transaction(async (tx) => {
        await lockMatch(tx, id);
        const m = await tx.match.findUnique({ where: { id } });
        if (!m || !visibleMatch(m)) throw new NotFoundException('Match not found');
        if (m.source !== 'demo')
          throw new ConflictException('Real match requires a verified cutoff');
        if (await this.liveRealAvailable(tx))
          throw new ConflictException(
            'A real live match is available. Use third-ball predictions.',
          );
        // Old contract callers may only book the immediate over before it starts.
        // New interface sends the game as well, so a rollover cannot accept a stale pick.
        const target =
          p.game === undefined
            ? nextOver(m.score as unknown as Score)
            : upcomingOver(m.score as unknown as Score);
        if (
          m.paused ||
          m.completedAt ||
          (m.startsAt && m.startsAt.getTime() > Date.now()) ||
          m.nextBallAt.getTime() <= Date.now() ||
          !target.open ||
          (p.game !== undefined && p.game !== target.game) ||
          p.innings !== target.innings ||
          (p.over === 0 ? 1 : p.over) !== target.over
        )
          throw new ConflictException('Prediction locked or not the next over');
        return tx.matchOverPick.create({
          data: {
            userId: req.user.id,
            matchId: id,
            game: target.game,
            innings: target.innings,
            over: target.over,
            bucket: p.bucket,
          },
        });
      });
    } catch (e) {
      uniqueError(e);
    }
  }
  @Get(':id/leaderboard') async leaderboard(@Param('id') id: string) {
    return this.publicRankings.read('over-rank:' + id, 2500, async () => {
      await this.match(id);
      const rows = await this.db.matchOverPick.groupBy({
        by: ['userId'],
        where: { matchId: id, points: { not: null } },
        _sum: { points: true },
        _count: { _all: true },
        orderBy: [{ _sum: { points: 'desc' } }, { userId: 'asc' }],
        take: 100,
      });
      const users = await this.db.user.findMany({
        where: { id: { in: rows.map((r) => r.userId) } },
        select: { id: true, name: true },
      });
      const names = new Map(users.map((u) => [u.id, u.name]));
      return rows.map((r, i) => ({
        rank: i + 1,
        userId: r.userId,
        name: names.get(r.userId) || 'Fan',
        points: r._sum.points || 0,
        predictions: r._count._all,
      }));
    });
  }
  @Get(':id/chat') async history(@Param('id') id: string) {
    await this.match(id);
    return (
      await this.db.matchChat.findMany({
        where: { matchId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      })
    ).reverse();
  }
  @Post(':id/chat') @UseGuards(AuthGuard) async chat(
    @Param('id') id: string,
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const { text } = parse(z.object({ text: z.string().trim().min(1).max(500) }), body);
    await this.match(id);
    const limit = () => new HttpException('At most 5 messages per 10 seconds', 429);
    if (
      (await this.db.matchChat.count({
        where: { userId: req.user.id, createdAt: { gt: new Date(Date.now() - 10000) } },
      })) >= 5
    )
      throw limit();
    const moderation = await moderateMatchChat(text);
    const row = await this.db.$transaction(async (tx) => {
      await lockUser(tx, req.user.id);
      if (
        (await tx.matchChat.count({
          where: { userId: req.user.id, createdAt: { gt: new Date(Date.now() - 10000) } },
        })) >= 5
      )
        throw limit();
      return tx.matchChat.create({
        data: { matchId: id, userId: req.user.id, name: req.user.name, text },
      });
    });
    await this.live.publishMatch(id, { type: 'chat', message: row });
    return { ...row, moderation };
  }
  private summaries = new PublicReads();
  @Get(':id/innings-summary') async summary(@Param('id') id: string) {
    const m = await this.match(id);
    if (m.source !== 'demo')
      return { highlights: [], source: 'Verified innings-end event not available' };
    const rows = await this.db.ballEvent.findMany({
      where: { matchId: id },
      orderBy: { sequence: 'desc' },
      take: 100,
      select: { id: true, score: true },
    });
    const last = rows.find((row) => {
      const s = row.score as unknown as Score;
      return s.status === 'COMPLETE' || s.legalBalls >= MAX_BALLS || s.wickets >= 10;
    });
    if (!last) return { highlights: [], source: 'Waiting for an innings to finish' };
    return this.summaries.read('summary:' + last.id, 3600000, () =>
      inningsHighlights(last.score as unknown as Score),
    );
  }
  @Post(':id/ask') async ask(@Param('id') id: string, @Body() body: unknown) {
    const { question } = parse(
      z.object({ question: z.string().trim().min(1).max(500) }),
      body,
    );
    const m = await this.match(id),
      s = m.score as unknown as Score;
    const previous =
      m.source === 'demo' && s.innings > 1
        ? await this.db.ballEvent.findFirst({
            where: {
              matchId: id,
              score: { path: ['game'], equals: s.game },
              AND: [{ score: { path: ['innings'], equals: 1 } }],
            },
            orderBy: { sequence: 'desc' },
            select: { score: true },
          })
        : null;
    return groundedAnswer(
      s,
      question,
      previous ? [previous.score as unknown as Score] : [],
    );
  }
  @Post(':id/simulate') @UseGuards(AuthGuard) @Roles('ADMIN') async simulate(
    @Param('id') id: string,
    @Req() req: AuthRequest,
  ) {
    const m = await this.match(id);
    if (m.source !== 'demo')
      throw new ForbiddenException('Real matches cannot be simulated');
    const row = await this.live.deliverDemo(id, true, req.user.id);
    if (!row) throw new ConflictException('Match not available');
    return { ok: true, seq: row.sequence, ball: row };
  }
}
