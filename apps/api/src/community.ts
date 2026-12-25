import { checkBasicContent } from './community-moderation';
import { answerMatch, fixtureAnswer } from './analyst';
import {
  Controller,
  Header,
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
  Delete,
  Param,
} from '@nestjs/common';
import { Db, lockUser } from './db';
import type { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { readPracticeWallet } from './practice-wallet';
import {
  CLUB_COST,
  CLUB_CAPACITY,
  choicesSchema,
  decodeVote,
  lockItem,
  removeItem,
  lockQuiz,
  dreamRosters,
  validateDream,
} from './community-games';
import { matchSource } from './data-mode';
import { LiveService } from './live';
import { AuthGuard, AuthRequest } from './auth';
import { parse, passwordHash, verifyPassword } from './security';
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
  private async canEnter(
    userId: string,
    roomId: string,
    tx: Pick<Prisma.TransactionClient, 'communityItem' | 'fanAction'> = this.db,
  ) {
    const room = await tx.communityItem.findUnique({ where: { id: roomId } });
    if (
      !room ||
      room.moderationStatus !== 'APPROVED' ||
      !['room', 'club'].includes(room.kind)
    )
      throw new NotFoundException('Room or club not found');
    if (
      room.ownerId !== userId &&
      !(await tx.fanAction.findUnique({
        where: { userId_kind_target: { userId, kind: 'join', target: roomId } },
      }))
    )
      throw new ForbiddenException('Join the room or club first');
    return room;
  }
  @Get('quiz') @Header('Cache-Control', 'no-store') async quiz() {
    const q = await this.db.quizQuestion.findFirst({
      where: { active: true, deletedAt: null },
      select: { id: true, q: true, options: true },
    });
    return q ?? { id: null, q: '', options: [] };
  }
  @Get('quiz/mine') @UseGuards(AuthGuard) async quizMine(
    @Req() req: AuthRequest,
    @Query('id') id: string,
  ) {
    const result = await this.db.fanAction.findUnique({
      where: { userId_kind_target: { userId: req.user.id, kind: 'quiz', target: id } },
    });
    return { result: result?.value ?? null };
  }
  @Get('rosters') rosters() {
    return dreamRosters(this.db);
  }
  @Get('memberships') @UseGuards(AuthGuard) async memberships(@Req() req: AuthRequest) {
    const rows = await this.db.fanAction.findMany({
      where: { userId: req.user.id, kind: 'join' },
      select: { target: true },
    });
    return rows.map((r) => r.target);
  }
  private async clubCount(
    tx: Pick<Prisma.TransactionClient, 'fanAction'>,
    item: { id: string; ownerId: string },
  ) {
    return (
      1 +
      (await tx.fanAction.count({
        where: { kind: 'join', target: item.id, userId: { not: item.ownerId } },
      }))
    );
  }
  private async chargeClub(tx: Prisma.TransactionClient, userId: string, id: string) {
    const { wallet } = await readPracticeWallet(tx, userId);
    if (wallet.available < CLUB_COST)
      throw new BadRequestException('Creating a fan club requires 150 practice points');
    await tx.ledger.create({
      data: {
        userId,
        reference: 'club:' + id,
        kind: 'PRACTICE_CLUB_CREATION',
        delta: -CLUB_COST,
      },
    });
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
    const filtered = rows.filter(
      (r) =>
        !search || JSON.stringify(r.body).toLowerCase().includes(search.toLowerCase()),
    );
    if (kind === 'club') {
      const joined = await this.db.fanAction.findMany({
        where: { kind: 'join', target: { in: filtered.map((x) => x.id) } },
        select: { target: true, userId: true },
      });
      const members = new Map<string, Set<string>>();
      for (const j of joined) {
        if (!members.has(j.target)) members.set(j.target, new Set());
        members.get(j.target)!.add(j.userId);
      }
      return filtered.map((item) => {
        const set = members.get(item.id) ?? new Set<string>();
        set.add(item.ownerId);
        return { ...item, memberCount: set.size, capacity: CLUB_CAPACITY };
      });
    }
    if (kind === 'poll') {
      const grouped = await this.db.fanAction.groupBy({
        by: ['target', 'value'],
        where: { kind: 'vote', target: { in: filtered.map((item) => item.id) } },
        _count: true,
      });
      const byPoll = new Map<string, { value: string; _count: number }[]>();
      for (const row of grouped) {
        if (!byPoll.has(row.target)) byPoll.set(row.target, []);
        byPoll.get(row.target)!.push(row);
      }
      return filtered.map((item) => ({
        ...item,
        pollStats: this.pollStats(item.body, byPoll.get(item.id) ?? []),
      }));
    }
    return filtered;
  }
  @Get('poll-selections') @UseGuards(AuthGuard) async pollSelections(
    @Req() req: AuthRequest,
    @Query('ids') ids: string,
  ) {
    const targets = parse(
      z.array(z.string().max(100)).max(100),
      String(ids || '')
        .split(',')
        .filter(Boolean),
    );
    const [items, rows] = await Promise.all([
      this.db.communityItem.findMany({
        where: { id: { in: targets }, kind: 'poll', moderationStatus: 'APPROVED' },
        select: { id: true, body: true },
      }),
      this.db.fanAction.findMany({
        where: { userId: req.user.id, kind: 'vote', target: { in: targets } },
        select: { target: true, value: true },
      }),
    ]);
    const values = new Map(rows.map((r) => [r.target, r.value]));
    return Object.fromEntries(
      items.map((item) => [
        item.id,
        decodeVote(values.get(item.id) ?? '', this.pollOptions(item.body).options),
      ]),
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
  // Dedicated conversation endpoint. Membership is checked on every page, not
  // merely when the socket connects or the user opens the chat screen.
  @Get('chat/:roomId')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(AuthGuard)
  async chatPage(
    @Req() req: AuthRequest,
    @Param('roomId') roomId: string,
    @Query('before') before?: string,
  ) {
    const id = parse(z.string().min(1).max(100), roomId);
    const userId = req.user.id;
    const room = id === 'global' ? null : await this.canEnter(userId, id);
    const metadata = room
      ? {
          id: room.id,
          title: (room.body as { title: string }).title,
          kind: room.kind,
          memberCount: await this.clubCount(this.db, room),
          capacity: room.kind === 'club' ? CLUB_CAPACITY : null,
        }
      : {
          id: 'global',
          title: 'Global fan chat',
          kind: 'global',
          memberCount: null,
          capacity: null,
        };
    const base = { kind: 'chat', parentId: id, moderationStatus: 'APPROVED' };
    let boundary: Prisma.CommunityItemWhereInput = {};
    if (before) {
      const parts = before.split('|');
      const [time, messageId] = parse(
        z.tuple([z.string().datetime(), z.string().min(1).max(100)]),
        parts,
      );
      const createdAt = new Date(time);
      boundary = {
        OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: messageId } }],
      };
    }
    const [rows, pending] = await Promise.all([
      this.db.communityItem.findMany({
        where: { ...base, ...boundary },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 51,
        select: {
          id: true,
          ownerId: true,
          ownerName: true,
          body: true,
          createdAt: true,
          moderationStatus: true,
        },
      }),
      before
        ? Promise.resolve([])
        : this.db.communityItem.findMany({
            where: {
              kind: 'chat',
              parentId: id,
              ownerId: userId,
              moderationStatus: { in: ['PENDING', 'REJECTED'] },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
            select: {
              id: true,
              ownerId: true,
              ownerName: true,
              body: true,
              createdAt: true,
              moderationStatus: true,
            },
          }),
    ]);
    const page = rows.slice(0, 50);
    const oldest = page[page.length - 1];
    return {
      room: metadata,
      rows: page.reverse(),
      pending,
      nextCursor:
        rows.length > 50 && oldest
          ? oldest.createdAt.toISOString() + '|' + oldest.id
          : null,
    };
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
    if (kind === 'chat' && parent && parent !== 'global')
      await this.canEnter(req.user.id, parent);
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
        options: choicesSchema.optional(),
        allowMultiple: z.boolean().optional(),
        rosterId: z.string().max(100).optional(),
        players: z.array(z.string().max(100)).max(11).optional(),
        requestId: z.string().uuid().optional(),
      }),
      body,
    );
    let extra: Record<string, any> = {};
    if (p.kind === 'dream') {
      if (!p.rosterId || !p.players)
        throw new BadRequestException('Select a verified team roster and eleven players');
      extra = await validateDream(this.db, p.rosterId, p.players);
    }
    if (p.kind === 'poll') {
      const options = parse(
        choicesSchema,
        p.options ??
          p.detail
            .split('|')
            .map((x) => x.trim())
            .filter(Boolean),
      );
      extra = {
        options,
        allowMultiple: p.allowMultiple === true,
        detail: options.join(' | '),
      };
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
    checkBasicContent(
      p.title + (p.kind === 'room' ? '' : ' ' + (extra.detail ?? p.detail)),
    );
    const createData = {
      kind: p.kind,
      moderationStatus: 'APPROVED',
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
        ...extra,
      },
    };
    if (p.kind === 'club') {
      if (!p.requestId)
        throw new BadRequestException('Refresh the page before creating a club');
      const id =
        'club-' +
        createHash('sha256')
          .update(req.user.id + ':' + p.requestId)
          .digest('hex')
          .slice(0, 40);
      return this.db.$transaction(async (tx) => {
        await lockUser(tx, req.user.id);
        const prior = await tx.communityItem.findUnique({ where: { id } });
        if (prior)
          return { ...prior, wallet: (await readPracticeWallet(tx, req.user.id)).wallet };
        if (await tx.ledger.findUnique({ where: { reference: 'club:' + id } }))
          throw new ConflictException('This creation was already completed');
        await this.chargeClub(tx, req.user.id, id);
        const item = await tx.communityItem.create({ data: { ...createData, id } });
        return { ...item, wallet: (await readPracticeWallet(tx, req.user.id)).wallet };
      });
    }
    const messageId =
      p.kind === 'chat' && p.requestId
        ? 'msg-' +
          createHash('sha256')
            .update(req.user.id + ':' + (p.parentId || 'global') + ':' + p.requestId)
            .digest('hex')
            .slice(0, 40)
        : null;
    const insert = (tx: Pick<Prisma.TransactionClient, 'communityItem'>) =>
      messageId
        ? tx.communityItem.upsert({
            where: { id: messageId },
            create: { ...createData, id: messageId },
            update: {},
          })
        : tx.communityItem.create({ data: createData });
    const item =
      p.kind === 'chat' && p.parentId && p.parentId !== 'global'
        ? await this.db.$transaction(async (tx) => {
            await lockItem(tx, p.parentId!);
            await this.canEnter(req.user.id, p.parentId!, tx);
            return insert(tx);
          })
        : await insert(this.db);
    if (p.kind === 'chat')
      await this.live.publishChat(p.parentId || 'global').catch(() => {});
    return publicItem(item);
  }
  @Put('items/:id/publish') @UseGuards(AuthGuard) async publish(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    const publishedItem = await this.db.$transaction(async (tx) => {
      await lockUser(tx, req.user.id);
      const initial = await tx.communityItem.findUnique({ where: { id } });
      if (!initial || initial.ownerId !== req.user.id) throw new NotFoundException();
      if (
        ['chat', 'comment'].includes(initial.kind) &&
        initial.parentId &&
        initial.parentId !== 'global'
      )
        await lockItem(tx, initial.parentId);
      await lockItem(tx, id);
      const item = await tx.communityItem.findUnique({ where: { id } });
      if (!item || item.ownerId !== req.user.id) throw new NotFoundException();
      if (item.moderationStatus !== 'PENDING')
        throw new ConflictException('Only pending entries can be published');
      const body = item.body as any;
      checkBasicContent(body.title + ' ' + body.detail);
      if (item.kind === 'club') await this.chargeClub(tx, req.user.id, id);
      if (item.kind === 'chat' && item.parentId && item.parentId !== 'global')
        await this.canEnter(req.user.id, item.parentId, tx);
      if (item.kind === 'comment') {
        const parent = await tx.communityItem.findUnique({
          where: { id: item.parentId || '' },
        });
        if (!parent || parent.moderationStatus !== 'APPROVED')
          throw new NotFoundException('Original post is unavailable');
      }
      const published = await tx.communityItem.update({
        where: { id },
        data: { moderationStatus: 'APPROVED' },
      });
      return item.kind === 'club'
        ? { ...published, wallet: (await readPracticeWallet(tx, req.user.id)).wallet }
        : published;
    });
    if (publishedItem.kind === 'chat')
      await this.live.publishChat(publishedItem.parentId || 'global').catch(() => {});
    return publishedItem;
  }
  @Delete('items/:id') @UseGuards(AuthGuard) async delete(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    const removed = await this.db.$transaction(async (tx) => {
      await lockItem(tx, id);
      const item = await tx.communityItem.findUnique({ where: { id } });
      if (!item || item.ownerId !== req.user.id) throw new NotFoundException();
      await removeItem(tx, id);
      return item;
    });
    if (removed.kind === 'chat')
      await this.live.publishChat(removed.parentId || 'global').catch(() => {});
    else if (['club', 'room'].includes(removed.kind))
      await this.live.publishChat(removed.id).catch(() => {});
    return { ok: true };
  }
  @Delete('clubs/:id/membership') @UseGuards(AuthGuard) async leave(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    const result = await this.db.$transaction(async (tx) => {
      await lockItem(tx, id);
      const club = await tx.communityItem.findUnique({ where: { id } });
      if (!club || club.kind !== 'club') throw new NotFoundException();
      if (club.ownerId === req.user.id)
        throw new BadRequestException('Club owners can delete their club instead');
      await tx.fanAction.deleteMany({
        where: { kind: 'join', target: id, userId: req.user.id },
      });
      return { ok: true };
    });
    await this.live.publishChat(id).catch(() => {});
    return result;
  }
  private async poll(tx: Pick<Prisma.TransactionClient, 'communityItem'>, id: string) {
    const item = await tx.communityItem.findUnique({ where: { id } });
    if (!item || item.kind !== 'poll' || item.moderationStatus !== 'APPROVED')
      throw new NotFoundException();
    return this.pollOptions(item.body);
  }
  private pollOptions(raw: unknown) {
    const body = raw as any;
    // Preserve existing pipe-separated polls, including older polls with more than ten options.
    const options: string[] = Array.isArray(body.options)
      ? body.options
      : [
          ...new Set<string>(
            String(body.detail || '')
              .split('|')
              .map((x: string) => x.trim())
              .filter(Boolean),
          ),
        ];
    return { options, allowMultiple: body.allowMultiple === true };
  }
  private pollStats(body: unknown, rows: { value: string; _count: number }[]) {
    const { options, allowMultiple } = this.pollOptions(body);
    const counts = new Map<string, number>();
    let voterCount = 0;
    for (const row of rows) {
      const selections = decodeVote(row.value, options);
      if (selections.length) voterCount += row._count;
      for (const label of selections)
        counts.set(label, (counts.get(label) || 0) + row._count);
    }
    return {
      allowMultiple,
      voterCount,
      options: options.map((label) => ({ label, count: counts.get(label) || 0 })),
    };
  }
  @Get('polls/:id/votes') async votes(@Param('id') id: string) {
    const config = await this.poll(this.db, id);
    const rows = await this.db.fanAction.findMany({
      where: { kind: 'vote', target: id },
      select: { value: true },
    });
    return this.pollStats(
      config,
      rows.map((r) => ({ ...r, _count: 1 })),
    );
  }
  @Get('polls/:id/mine') @UseGuards(AuthGuard) async ownVote(
    @Req() req: AuthRequest,
    @Param('id') id: string,
  ) {
    const { options } = await this.poll(this.db, id);
    const row = await this.db.fanAction.findUnique({
      where: { userId_kind_target: { userId: req.user.id, kind: 'vote', target: id } },
    });
    return { selected: row ? decodeVote(row.value, options) : [] };
  }
  @Put('polls/:id/vote') @UseGuards(AuthGuard) async vote(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { choices } = parse(
      z.object({ choices: z.array(z.string().max(128)).max(10) }),
      body,
    );
    return this.db.$transaction(async (tx) => {
      await lockItem(tx, id);
      const { options, allowMultiple } = await this.poll(tx, id);
      if (
        new Set(choices).size !== choices.length ||
        (!allowMultiple && choices.length > 1) ||
        choices.some((c) => !options.includes(c))
      )
        throw new BadRequestException('Invalid poll choice');
      const key = { userId: req.user.id, kind: 'vote', target: id };
      if (!choices.length) await tx.fanAction.deleteMany({ where: key });
      else
        await tx.fanAction.upsert({
          where: { userId_kind_target: key },
          create: { ...key, value: 'choices:' + JSON.stringify(choices) },
          update: { value: 'choices:' + JSON.stringify(choices) },
        });
      return { selected: choices };
    });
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
      return this.db.$transaction(async (tx) => {
        await lockQuiz(tx);
        const q = await tx.quizQuestion.findUnique({ where: { id: p.target } });
        if (
          !q ||
          !q.active ||
          q.deletedAt ||
          !Array.isArray(q.options) ||
          !q.options.includes(p.value)
        )
          throw new BadRequestException('Quiz expired or invalid option');
        const key = { userId: req.user.id, kind: 'quiz', target: p.target };
        const existing = await tx.fanAction.findUnique({
          where: { userId_kind_target: key },
        });
        if (existing) return existing;
        return tx.fanAction.create({
          data: { ...key, value: p.value === q.correctOption ? 'correct' : 'wrong' },
        });
      });
    }
    if (p.kind === 'vote') return this.vote(req, p.target, { choices: [p.value] });
    if (p.kind === 'join') {
      const result = await this.db.$transaction(async (tx) => {
        await lockItem(tx, p.target);
        const item = await tx.communityItem.findUnique({ where: { id: p.target } });
        if (
          !item ||
          item.moderationStatus !== 'APPROVED' ||
          !['room', 'club'].includes(item.kind)
        )
          throw new NotFoundException();
        if (item.kind === 'room' && !verifyPassword(p.value, (item.body as any).detail))
          throw new ForbiddenException('Invalid room invitation code');
        const key = { userId: req.user.id, kind: 'join', target: p.target };
        if (
          item.ownerId === req.user.id ||
          (await tx.fanAction.findUnique({ where: { userId_kind_target: key } }))
        )
          return { value: 'joined' };
        if (item.kind === 'club' && (await this.clubCount(tx, item)) >= CLUB_CAPACITY)
          throw new ConflictException('This club is full (20 members)');
        return tx.fanAction.create({ data: { ...key, value: 'joined' } });
      });
      await this.live.publishChat(p.target).catch(() => {});
      return result;
    }
    if (p.kind === 'like') {
      const item = await this.db.communityItem.findUnique({ where: { id: p.target } });
      if (
        !item ||
        item.moderationStatus !== 'APPROVED' ||
        !['post', 'short', 'debate', 'comment'].includes(item.kind)
      )
        throw new NotFoundException();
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
