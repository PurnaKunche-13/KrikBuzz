import { checkBasicContent, moderateCommunity } from './community-moderation';
import { answerMatch, fixtureAnswer } from './analyst';
import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  Query,
  UseGuards,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
  Put,
  ConflictException,
} from '@nestjs/common';
import { Db } from './db';
import { matchSource } from './data-mode';
import { LiveService } from './live';
import { AuthGuard, AuthRequest } from './auth';
import { parse, uniqueError, passwordHash, verifyPassword } from './security';
import { z } from 'zod';
import type { Score } from '@krikbuzz/contracts';
const kinds = [
  'post',
  'short',
  'club',
  'room',
  'debate',
  'chat',
  'local',
  'dream',
  'poll',
  'comment',
] as const;
const text = z.string().trim().min(1).max(2000);
const quiz = [
  {
    q: 'How many legal deliveries are in an over?',
    options: ['4', '6', '8'],
    answer: '6',
  },
  {
    q: 'How many players are in a cricket XI?',
    options: ['9', '11', '12'],
    answer: '11',
  },
  {
    q: 'What is a score of zero called?',
    options: ['Duck', 'Eagle', 'Birdie'],
    answer: 'Duck',
  },
  {
    q: 'How many runs for a boundary without bouncing?',
    options: ['4', '5', '6'],
    answer: '6',
  },
  {
    q: 'Which player delivers the ball?',
    options: ['Bowler', 'Keeper', 'Umpire'],
    answer: 'Bowler',
  },
  {
    q: 'What does LBW stand for?',
    options: ['Leg before wicket', 'Long boundary win', 'Last ball wicket'],
    answer: 'Leg before wicket',
  },
];
const today = () => new Date().toISOString().slice(0, 10);
const daily = () => quiz[Math.floor(Date.now() / 86400000) % quiz.length];
function publicItem(item: any) {
  if (item.kind === 'room')
    return { ...item, body: { title: item.body.title, detail: '' } };
  return item;
}
@Controller('community')
export class CommunityController {
  constructor(
    private db: Db,
    private live: LiveService,
  ) {}
  private async canEnter(userId: string, roomId: string) {
    const room = await this.db.communityItem.findUnique({ where: { id: roomId } });
    if (
      !room ||
      room.moderationStatus !== 'APPROVED' ||
      !['room', 'club'].includes(room.kind)
    )
      throw new NotFoundException('Room or club not found');
    if (
      room.ownerId !== userId &&
      !(await this.db.fanAction.findUnique({
        where: { userId_kind_target: { userId, kind: 'join', target: roomId } },
      }))
    )
      throw new ForbiddenException('Join the room or club first');
    return room;
  }
  @Get('quiz') quiz() {
    const { q, options } = daily();
    return { day: today(), q, options };
  }
  @Get('items') async items(
    @Query('kind') kind: string,
    @Query('parent') parent?: string,
    @Query('search') search?: string,
  ) {
    if (!['post', 'short', 'club', 'debate', 'local', 'poll', 'comment'].includes(kind))
      throw new ForbiddenException('Use signed-in endpoint');
    if (kind === 'comment') {
      if (!parent) throw new BadRequestException('Parent required');
      const item = await this.db.communityItem.findUnique({ where: { id: parent } });
      if (
        !item ||
        item.moderationStatus !== 'APPROVED' ||
        !['post', 'debate', 'short', 'poll'].includes(item.kind)
      )
        throw new NotFoundException();
    }
    const rows = await this.db.communityItem.findMany({
      where: {
        kind,
        moderationStatus: 'APPROVED',
        ...(parent ? { parentId: parent } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.filter(
      (r) =>
        !search || JSON.stringify(r.body).toLowerCase().includes(search.toLowerCase()),
    );
  }
  @Get('mine') @UseGuards(AuthGuard) async mine(
    @Req() req: AuthRequest,
    @Query('kind') kind: string,
    @Query('parent') parent?: string,
  ) {
    if (kind === 'room') {
      const joined = await this.db.fanAction.findMany({
        where: { userId: req.user.id, kind: 'join' },
        select: { target: true },
      });
      return (
        await this.db.communityItem.findMany({
          where: {
            kind: 'room',
            OR: [{ ownerId: req.user.id }, { id: { in: joined.map((j) => j.target) } }],
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        })
      ).map(publicItem);
    }
    if (kind === 'dream')
      return this.db.communityItem.findMany({
        where: { kind, ownerId: req.user.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    if (kind === 'chat') {
      if (parent && parent !== 'global') await this.canEnter(req.user.id, parent);
      return (
        await this.db.communityItem.findMany({
          where: { kind, moderationStatus: 'APPROVED', parentId: parent || 'global' },
          orderBy: { createdAt: 'desc' },
          take: 100,
        })
      ).reverse();
    }
    if (kind === 'following') {
      const follows = await this.db.fanAction.findMany({
        where: { userId: req.user.id, kind: 'follow' },
        select: { target: true },
      });
      return this.db.communityItem.findMany({
        where: {
          kind: 'post',
          moderationStatus: 'APPROVED',
          ownerId: { in: follows.map((f) => f.target) },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    }
    throw new BadRequestException('Unknown private section');
  }
  @Get('pending')
  @UseGuards(AuthGuard)
  async pending(
    @Req() req: AuthRequest,
    @Query('kind') kind: string,
    @Query('parent') parent?: string,
  ) {
    if (
      !['post', 'short', 'club', 'debate', 'chat', 'local', 'poll', 'comment'].includes(
        kind,
      )
    )
      return [];
    return this.db.communityItem.findMany({
      where: {
        ownerId: req.user.id,
        kind,
        moderationStatus: { in: ['PENDING', 'REJECTED'] },
        ...(kind === 'chat'
          ? { parentId: parent || 'global' }
          : kind === 'comment'
            ? { parentId: parent || '' }
            : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Post('items') @UseGuards(AuthGuard) async create(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const p = parse(
      z.object({
        kind: z.enum(kinds),
        title: text,
        detail: z.string().trim().max(2000).default(''),
        parentId: z.string().max(100).optional(),
      }),
      body,
    );
    if (p.kind === 'dream') {
      const names = p.detail
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      if (names.length !== 11 || new Set(names.map((n) => n.toLowerCase())).size !== 11)
        throw new BadRequestException(
          'Enter exactly eleven distinct players separated by commas',
        );
    }
    if (p.kind === 'short') {
      try {
        const url = new URL(p.detail);
        if (url.protocol !== 'https:' || !/\.(mp4|webm|ogg)$/i.test(url.pathname))
          throw Error();
      } catch {
        throw new BadRequestException('Use a direct HTTPS MP4, WebM or Ogg video URL');
      }
    }
    if (
      p.kind === 'poll' &&
      new Set(
        p.detail
          .split('|')
          .map((x) => x.trim())
          .filter(Boolean),
      ).size < 2
    )
      throw new BadRequestException('Enter at least two choices separated by |');
    if (p.kind === 'room' && (p.detail.length < 8 || p.detail.length > 128))
      throw new BadRequestException('Room invitation code needs 8–128 characters');
    if (p.kind === 'chat' && p.parentId && p.parentId !== 'global')
      await this.canEnter(req.user.id, p.parentId);
    if (p.kind === 'comment') {
      if (!p.parentId) throw new BadRequestException('Parent required');
      const parent = await this.db.communityItem.findUnique({
        where: { id: p.parentId },
      });
      if (
        !parent ||
        parent.moderationStatus !== 'APPROVED' ||
        !['post', 'debate', 'short', 'poll'].includes(parent.kind)
      )
        throw new NotFoundException();
    }
    let moderationStatus: 'APPROVED' | 'PENDING' = 'APPROVED';
    if (p.kind === 'room') checkBasicContent(p.title);
    else if (p.kind !== 'dream')
      moderationStatus = await moderateCommunity(p.title + ' ' + p.detail);
    const item = await this.db.communityItem.create({
      data: {
        kind: p.kind,
        moderationStatus,
        ownerId: req.user.id,
        ownerName: req.user.name,
        parentId:
          p.kind === 'chat'
            ? p.parentId || 'global'
            : p.kind === 'comment'
              ? p.parentId
              : null,
        body: {
          title: p.title,
          detail: p.kind === 'room' ? passwordHash(p.detail) : p.detail,
        },
      },
    });
    if (p.kind === 'chat' && moderationStatus === 'APPROVED')
      await this.live.publishChat(p.parentId || 'global').catch(() => {});
    return publicItem(item);
  }
  @Post('action') @UseGuards(AuthGuard) async action(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const p = parse(
      z.object({
        kind: z.enum(['like', 'follow', 'join', 'vote', 'reaction', 'quiz']),
        target: z.string().min(1).max(100),
        value: z.string().min(1).max(128),
      }),
      body,
    );
    if (p.kind === 'quiz') {
      if (p.target !== today() || !daily().options.includes(p.value))
        throw new BadRequestException('Quiz expired or invalid option');
      try {
        return await this.db.fanAction.create({
          data: {
            userId: req.user.id,
            kind: p.kind,
            target: p.target,
            value: p.value === daily().answer ? 'correct' : 'wrong',
          },
        });
      } catch (e) {
        uniqueError(e);
      }
    }
    if (p.kind === 'join' || p.kind === 'vote' || p.kind === 'like') {
      const item = await this.db.communityItem.findUnique({ where: { id: p.target } });
      if (!item || item.moderationStatus !== 'APPROVED') throw new NotFoundException();
      const detail = (item.body as any).detail as string;
      if (p.kind === 'join') {
        if (!['room', 'club'].includes(item.kind)) throw new BadRequestException();
        if (item.kind === 'room' && !verifyPassword(p.value, detail))
          throw new ForbiddenException('Invalid room invitation code');
        p.value = 'joined';
      }
      if (
        p.kind === 'vote' &&
        (item.kind !== 'poll' ||
          !detail
            .split('|')
            .map((x) => x.trim())
            .includes(p.value))
      )
        throw new BadRequestException('Invalid choice');
      if (
        p.kind === 'like' &&
        !['post', 'short', 'debate', 'comment'].includes(item.kind)
      )
        throw new BadRequestException();
    }
    if (
      p.kind === 'reaction' &&
      (!['Cheer', 'Six!', 'Wicket!', 'Applause'].includes(p.value) ||
        !(await this.db.match.findUnique({ where: { id: p.target } })))
    )
      throw new BadRequestException('Invalid reaction');
    if (
      p.kind === 'follow' &&
      !(await this.db.user.findUnique({ where: { id: p.target } }))
    )
      throw new NotFoundException();
    return this.db.fanAction.upsert({
      where: {
        userId_kind_target: { userId: req.user.id, kind: p.kind, target: p.target },
      },
      create: { ...p, userId: req.user.id },
      update: { value: p.value },
    });
  }
  @Get('counts') async counts(@Query('target') target: string) {
    return this.db.fanAction.groupBy({
      by: ['kind', 'value'],
      where: { target, kind: { in: ['like', 'vote', 'reaction'] } },
      _count: true,
    });
  }
  @Get('trophies') @UseGuards(AuthGuard) async trophies(@Req() req: AuthRequest) {
    const wins = await this.db.practicePrediction.count({
      where: { userId: req.user.id, status: 'CORRECT' },
    });
    const correct = await this.db.fanAction.count({
      where: { userId: req.user.id, kind: 'quiz', value: 'correct' },
    });
    return [
      { name: 'First prediction win', earned: wins >= 1 },
      { name: 'Cricket expert', earned: wins >= 10 },
      { name: 'Quiz champion', earned: correct >= 3 },
    ];
  }
  @Get('profile') @UseGuards(AuthGuard) async profile(@Req() req: AuthRequest) {
    return (
      (await this.db.fanProfile.findUnique({ where: { userId: req.user.id } })) ?? {
        bio: '',
        favoriteTeam: '',
        favoritePlayer: '',
        wickets: true,
        smart: true,
      }
    );
  }
  @Put('profile') @UseGuards(AuthGuard) profileUpdate(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    const p = parse(
      z.object({
        bio: z.string().max(500),
        favoriteTeam: z.string().max(100),
        favoritePlayer: z.string().max(100),
        wickets: z.boolean(),
        smart: z.boolean(),
      }),
      body,
    );
    return this.db.fanProfile.upsert({
      where: { userId: req.user.id },
      create: { userId: req.user.id, ...p },
      update: p,
    });
  }
  @Post('analyst') @UseGuards(AuthGuard) async analyst(
    @Body() body: unknown,
    @Req() req: AuthRequest,
  ) {
    const p = parse(z.object({ matchId: z.string().optional(), question: text }), body);
    if (/\b(next|upcoming)\s+(match|game|fixture)(es|s)?\b/i.test(p.question)) {
      const rows = await this.db.match.findMany({
        where: {
          source: matchSource(),
          completedAt: null,
          startsAt: { gt: new Date() },
          score: { path: ['status'], equals: 'UPCOMING' },
        },
        select: { teamA: true, teamB: true, name: true, startsAt: true },
        orderBy: { startsAt: 'asc' },
        take: 300,
      });
      const q = p.question.toLowerCase();
      const named = rows.find((m) =>
        [m.teamA, m.teamB].some((t) => t.length > 1 && q.includes(t.toLowerCase())),
      );
      const generic =
        /^(?:(?:when|what|which)\s+(?:is\s+)?(?:the\s+)?)?(?:next|upcoming)\s+(?:match|game|fixture)(?:es|s)?[?.! ]*$/i.test(
          q,
        );
      return fixtureAnswer(named ?? (generic ? rows[0] : undefined));
    }
    if (!p.matchId) throw new BadRequestException('Select a match first.');
    const m = await this.db.match.findUnique({ where: { id: p.matchId } });
    if (!m || m.source !== matchSource())
      throw new NotFoundException('Match unavailable');
    const profile = process.env.AI_API_KEY
      ? await this.db.fanProfile.findUnique({ where: { userId: req.user.id } })
      : null;
    return answerMatch(m.score as unknown as Score, p.question, {
      team: profile?.favoriteTeam,
      player: profile?.favoritePlayer,
    });
  }
}
