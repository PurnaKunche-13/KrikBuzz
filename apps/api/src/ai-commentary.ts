import {
  Controller,
  Get,
  Param,
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { aiChoice, ballLines, inningsHighlights } from './contract-ai';
import type { Score } from '@krikbuzz/contracts';
import { Db } from './db';
import { LiveService } from './live';
import { MAX_BALLS } from './engine';
@Injectable()
export class CommentaryWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private busy = false;
  private nextBackfill = 0;
  private log = new Logger(CommentaryWorker.name);
  constructor(
    private db: Db,
    private live: LiveService,
  ) {}
  onModuleInit() {
    if (process.env.KB_ROLE !== 'api')
      this.timer = setInterval(() => void this.tick(), 1500);
  }
  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    while (this.busy) await new Promise((r) => setTimeout(r, 50));
  }
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      // The durable BallEvent log itself is the source of jobs: no lost enqueue if the process crashes.
      // Backfill historic deliveries as well as new ones; exclude non-delivery provider corrections.
      if (Date.now() >= this.nextBackfill) {
      await this.db.$executeRaw`
        INSERT INTO "ContractAIJob" ("eventId","matchId","sequence")
        SELECT b.id,b."matchId",b.sequence FROM "BallEvent" b
        LEFT JOIN "ContractAIJob" j ON j."eventId"=b.id
        WHERE b."matchId"='demo' AND j."eventId" IS NULL AND b."eventKind"='DELIVERY'
        ORDER BY b."createdAt" ASC LIMIT 40 ON CONFLICT ("eventId") DO NOTHING`;
      this.nextBackfill = Date.now() + 15000;
      }
      if (!process.env.AI_API_KEY?.trim() || process.env.AI_AUTO_COMMENTARY === 'false')
        return;
      const now = new Date(),
        lease = new Date(Date.now() + 45000);
      const jobs = await this.db.contractAIJob.findMany({
        where: {
          matchId: 'demo',
          completedAt: null,
          nextAttemptAt: { lte: now },
          OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
        },
        orderBy: [{ nextAttemptAt: 'asc' }, { sequence: 'desc' }],
        take: 2,
      });
      await Promise.allSettled(
        jobs.map(async (job) => {
          const claimed = await this.db.contractAIJob.updateMany({
            where: {
              eventId: job.eventId,
              completedAt: null,
              OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
            },
            data: { leaseUntil: lease, attempts: { increment: 1 } },
          });
          if (!claimed.count) return;
          try {
            const event = await this.db.ballEvent.findUniqueOrThrow({
              where: { id: job.eventId },
            });
            const s = event.score as unknown as Score;
            const lines = ballLines(s, event.outcome);
            const chosen = await aiChoice(
              'Select a concise factual delivery commentary. Never add facts.',
              { lines },
              ['0', '1'],
            );
            if (chosen === null) throw Error('Invalid or unavailable AI commentary');
            const text = lines[Number(chosen)];
            const end =
              !event.matchId.startsWith('sm-') &&
              (s.status === 'COMPLETE' || s.legalBalls >= MAX_BALLS || s.wickets >= 10);
            const summary = end ? await inningsHighlights(s) : null;
            if (summary && !summary.source.startsWith('AI-'))
              throw Error('Innings summary pending');
            await this.db.$transaction(async (tx) => {
              const confirmed = await tx.contractAIJob.updateMany({
                where: { eventId: job.eventId, leaseUntil: lease, completedAt: null },
                data: {
                  completedAt: new Date(),
                  leaseUntil: null,
                  ...(summary ? { summary } : {}),
                },
              });
              if (!confirmed.count) return;
              await tx.aICommentary.upsert({
                where: { eventId: job.eventId },
                create: {
                  eventId: job.eventId,
                  matchId: job.matchId,
                  sequence: job.sequence,
                  text,
                },
                update: { text },
              });
            });
            await this.live.publishMatch(job.matchId, {
              type: 'commentary',
              seq: job.sequence,
              eventId: job.eventId,
              text,
              source: 'AI-selected verified commentary',
            });
            if (summary)
              await this.live.publishMatch(job.matchId, {
                type: 'innings_summary',
                seq: job.sequence,
                ...summary,
              });
          } catch (e) {
            await this.db.contractAIJob.updateMany({
              where: { eventId: job.eventId, leaseUntil: lease },
              data: {
                leaseUntil: null,
                nextAttemptAt: new Date(
                  Date.now() + Math.min(300000, 2000 * 2 ** Math.min(job.attempts, 8) + Math.floor(Math.random() * 1000)),
                ),
              },
            });
            this.log.warn('AI job deferred: ' + job.eventId + ' category=' + (e instanceof Error ? e.name : 'unknown') + ' code=' + ((e as {code?: string})?.code ?? 'AI_OR_PUBLICATION')); 
          }
        }),
      );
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
