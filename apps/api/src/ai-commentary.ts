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
import { aiChoice, ballLines } from './contract-ai';
import type { Score } from '@krikbuzz/contracts';
import { Db } from './db';
@Injectable()
export class CommentaryWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private busy = false;
  private log = new Logger(CommentaryWorker.name);
  constructor(private db: Db) {}
  onModuleInit() {
    if (process.env.KB_ROLE === 'api') return;
    if (process.env.AI_API_KEY && process.env.AI_AUTO_COMMENTARY !== 'false')
      this.timer = setInterval(() => void this.tick(), 2000);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const fresh = await this.db.$queryRaw<
        {
          id: string;
          matchId: string;
          sequence: number;
          outcome: string;
          score: unknown;
        }[]
      >`
        SELECT b.id,b."matchId",b.sequence,b.outcome,b.score FROM "BallEvent" b
        JOIN "Match" m ON m.id=b."matchId"
        LEFT JOIN "AICommentary" a ON a."eventId"=b.id
        WHERE a."eventId" IS NULL AND (m.source=${matchSource()} OR m.id='demo') 
        AND b."createdAt">=NOW()-INTERVAL '1 day'
        ORDER BY b."createdAt" DESC LIMIT 4`;
      await Promise.all(
        fresh.map(async (next) => {
          const lines = ballLines(next.score as Score, next.outcome);
          const chosen = await aiChoice(
            'Select the most suitable single commentary line for this delivery; choose 0 or 1. Do not invent facts.',
            { event: next, lines },
            ['0', '1'],
          );
          if (chosen === null) return;
          await this.db.aICommentary.upsert({
            where: { eventId: next.id },
            create: {
              eventId: next.id,
              matchId: next.matchId,
              sequence: next.sequence,
              text: lines[Number(chosen)],
            },
            update: {},
          });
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
