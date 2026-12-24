import {
  Controller,
  Get,
  Param,
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { matchSource } from './data-mode';
import { Db } from './db';
@Injectable()
export class CommentaryWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private busy = false;
  private log = new Logger(CommentaryWorker.name);
  constructor(private db: Db) {}
  onModuleInit() {
    if (process.env.KB_ROLE === 'api') return;
    if (process.env.AI_API_KEY && process.env.AI_AUTO_COMMENTARY === 'true')
      this.timer = setInterval(() => void this.tick(), 4000);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const fresh = await this.db.ballEvent.findMany({
        where: {
          match: { source: matchSource() },
          createdAt: { gte: new Date(Date.now() - 300000) },
        },
        orderBy: { createdAt: 'asc' },
        take: 200,
      });
      const done = await this.db.aICommentary.findMany({
        where: { eventId: { in: fresh.map((x) => x.id) } },
        select: { eventId: true },
      });
      const set = new Set(done.map((x) => x.eventId));
      const next = fresh.find((x) => !set.has(x.id));
      if (!next) return;
      const r = await fetch(
        process.env.AI_API_URL || 'https://api.openai.com/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + process.env.AI_API_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: process.env.AI_MODEL || 'gpt-4o-mini',
            messages: [
              {
                role: 'system',
                content:
                  'Write one concise cricket commentary sentence from supplied cricket provider or explicitly labeled simulator event. Do not invent details.',
              },
              { role: 'user', content: JSON.stringify(next) },
            ],
          }),
          signal: AbortSignal.timeout(12000),
        },
      );
      if (!r.ok) throw new Error('AI provider returned ' + r.status);
      const data = await r.json();
      const text = String(data.choices?.[0]?.message?.content || '').slice(0, 500);
      if (text)
        await this.db.aICommentary.upsert({
          where: { eventId: next.id },
          create: {
            eventId: next.id,
            matchId: next.matchId,
            sequence: next.sequence,
            text,
          },
          update: {},
        });
    } catch (e) {
      this.log.warn(String(e));
    } finally {
      this.busy = false;
    }
  }
}
@Controller('ai-commentary')
export class CommentaryController {
  constructor(private db: Db) {}
  @Get(':id') list(@Param('id') id: string) {
    return this.db.aICommentary.findMany({
      where: { matchId: id },
      orderBy: { sequence: 'desc' },
      take: 100,
    });
  }
}
