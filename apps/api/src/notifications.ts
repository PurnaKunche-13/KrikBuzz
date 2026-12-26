import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Req,
  Param,
  UseGuards,
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Db } from './db';
import { AuthGuard, AuthRequest } from './auth';
import { parse } from './security';
import { z } from 'zod';
import webpush from 'web-push';
import { matchSource, sourceFor } from './data-mode';
import type { BallEvent } from '@krikbuzz/contracts';
const allowedPush = (endpoint: string) => {
  try {
    const u = new URL(endpoint);
    return (
      u.protocol === 'https:' &&
      [
        'fcm.googleapis.com',
        'updates.push.services.mozilla.com',
        'web.push.apple.com',
        'notify.windows.com',
      ].some((h) => u.hostname === h || u.hostname.endsWith('.' + h))
    );
  } catch {
    return false;
  }
};
@Injectable()
export class NotificationWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  private log = new Logger(NotificationWorker.name);
  private enabled = false;
  constructor(private db: Db) {}
  onModuleInit() {
    if (process.env.KB_ROLE === 'api') return;
    if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
      webpush.setVapidDetails(
        process.env.VAPID_SUBJECT || 'mailto:admin@example.com',
        process.env.VAPID_PUBLIC_KEY,
        process.env.VAPID_PRIVATE_KEY,
      );
      this.enabled = true;
    }
    this.timer = setInterval(() => void this.tick(), 2000);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  private async notify(userId: string, key: string, title: string, detail: string) {
    try {
      await this.db.fanNotification.create({ data: { userId, key, title, detail } });
    } catch (e) {
      if ((e as any)?.code === 'P2002') return;
      throw e;
    }
    if (!this.enabled) return;
    const subscriptions = await this.db.fanPushSubscription.findMany({
      where: { userId },
    });
    for (const sub of subscriptions) {
      if (!allowedPush(sub.endpoint)) continue;
      try {
        await webpush.sendNotification(
          sub.data as unknown as webpush.PushSubscription,
          JSON.stringify({ title, body: detail, tag: key }),
          { TTL: 300, timeout: 3000 },
        );
      } catch (e) {
        if ([404, 410].includes((e as any).statusCode))
          await this.db.fanPushSubscription.deleteMany({
            where: { endpoint: sub.endpoint },
          });
        else this.log.warn('Push delivery failed; inbox retained');
      }
    }
  }
  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const due = await this.db.fanReminder.findMany({
        where: { sent: false, dueAt: { lte: new Date() } },
        take: 100,
      });
      for (const r of due) {
        const m = await this.db.match.findUnique({ where: { id: r.matchId } });
        if (m && m.source === sourceFor(r.matchId))
          await this.notify(
            r.userId,
            'reminder:' + r.id,
            r.kind + ' reminder',
            m.name +
              ' • ' +
              m.teamA +
              ' vs ' +
              m.teamB +
              (m.source === 'demo' ? ' (simulation)' : ''),
          );
        await this.db.fanReminder.update({ where: { id: r.id }, data: { sent: true } });
      }
      const events = await this.db.eventOutbox.findMany({
        where: {
          notifiedAt: null,
          ...(matchSource() === 'sportmonks'
            ? { OR: [{ matchId: 'demo' }, { matchId: { startsWith: 'sm-' } }] }
            : { matchId: { not: { startsWith: 'sm-' } } }),
        },
        orderBy: { createdAt: 'asc' },
        take: 50,
      });
      for (const e of events) {
        const ball = e.payload as unknown as BallEvent;
        const s = ball.score;
        if (
          ball.outcome === 'WICKET' ||
          ball.outcome === 'SIX' ||
          s.status === 'COMPLETE' ||
          s.legalBalls === 1
        ) {
          const profiles = await this.db.fanProfile.findMany({
            where: { OR: [{ wickets: true }, { smart: true }] },
          });
          for (const p of profiles) {
            const team = p.favoriteTeam.toLowerCase(),
              player = p.favoritePlayer.toLowerCase();
            const matchesTeam =
              !!team &&
              [s.batting, s.bowling].some((x) => x.toLowerCase().includes(team));
            const matchesPlayer =
              !!player &&
              [s.lastBatter, s.lastBowler].some((x) => x?.toLowerCase().includes(player));
            if (
              (ball.outcome === 'WICKET' && p.wickets) ||
              (p.smart && (matchesTeam || matchesPlayer))
            )
              await this.notify(
                p.userId,
                'ball:' + e.id,
                ball.outcome === 'WICKET'
                  ? 'Wicket!'
                  : s.status === 'COMPLETE'
                    ? 'Match complete'
                    : 'Cricket update',
                (s.commentary || '') +
                  (s.scoreAvailable === false ? '' : ' ' + s.runs + '/' + s.wickets),
              );
          }
        }
        await this.db.eventOutbox.update({
          where: { id: e.id },
          data: { notifiedAt: new Date() },
        });
      }
    } catch (e) {
      this.log.warn(String(e));
    } finally {
      this.running = false;
    }
  }
}
@Controller('notifications')
@UseGuards(AuthGuard)
export class NotificationController {
  constructor(private db: Db) {}
  @Get() list(@Req() req: AuthRequest) {
    return this.db.fanNotification.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Put('read') read(@Req() req: AuthRequest) {
    return this.db.fanNotification.updateMany({
      where: { userId: req.user.id, read: false },
      data: { read: true },
    });
  }
  @Get('reminders') reminders(@Req() req: AuthRequest) {
    return this.db.fanReminder.findMany({
      where: { userId: req.user.id },
      orderBy: { dueAt: 'asc' },
      take: 100,
    });
  }
  @Post('reminders') async reminder(@Req() req: AuthRequest, @Body() body: unknown) {
    const p = parse(
      z.object({
        matchId: z.string(),
        kind: z.enum(['Match', 'Toss', 'Playing XI', 'Innings']),
        dueAt: z.string().datetime(),
      }),
      body,
    );
    if (Date.parse(p.dueAt) <= Date.now())
      throw new BadRequestException('Choose a future reminder time');
    if (!(await this.db.match.findUnique({ where: { id: p.matchId } })))
      throw new NotFoundException();
    const dueAt = new Date(p.dueAt);
    return this.db.fanReminder.upsert({
      where: {
        userId_matchId_kind_dueAt: {
          userId: req.user.id,
          matchId: p.matchId,
          kind: p.kind,
          dueAt,
        },
      },
      create: { ...p, dueAt, userId: req.user.id },
      update: {},
    });
  }
  @Delete('reminders/:id') cancel(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.db.fanReminder.deleteMany({ where: { id, userId: req.user.id } });
  }
  @Get('push-key') key() {
    return { publicKey: process.env.VAPID_PUBLIC_KEY || null };
  }
  @Post('subscribe') async subscribe(@Req() req: AuthRequest, @Body() body: unknown) {
    const p = parse(
      z.object({
        endpoint: z.string().url().max(2048),
        keys: z.object({ p256dh: z.string().max(256), auth: z.string().max(256) }),
      }),
      body,
    );
    if (!allowedPush(p.endpoint))
      throw new BadRequestException('Unsupported push service');
    return this.db.fanPushSubscription.upsert({
      where: { endpoint: p.endpoint },
      create: { endpoint: p.endpoint, userId: req.user.id, data: p },
      update: { userId: req.user.id, data: p },
    });
  }
  @Post('unsubscribe') async unsubscribe(@Req() req: AuthRequest, @Body() body: unknown) {
    const p = parse(z.object({ endpoint: z.string().url() }), body);
    return this.db.fanPushSubscription.deleteMany({
      where: { endpoint: p.endpoint, userId: req.user.id },
    });
  }
}
