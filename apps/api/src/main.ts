import './load-env';
import 'reflect-metadata';
import { Module, Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { NestFactory, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { NativeHub } from './native-hub';
import { MatchContractController } from './match-contract';
import { Db } from './db';
import { RewardImageController } from './reward-image';
import { AuthService, AuthController, AuthGuard } from './auth';
import { LiveService, LiveGateway, MatchController } from './live';
import {
  AdminController,
  PredictionController,
  LeaderboardController,
  RewardsController,
  PlatformController,
} from './fans';
import { checkConfig, isWorker, ownWorker, PublicReads } from './runtime';
import { cricketMode } from './data-mode';

import { FastScoreService } from './fast-score';
import { SportmonksService, CricketDataController } from './sportmonks';
import { CommunityController } from './community';
import { CricketController, CricketAdminController } from './cricket-management';
import { CommentaryController, CommentaryWorker } from './ai-commentary';
import { NotificationController, NotificationWorker } from './notifications';
@Controller()
class Health {
  private reads = new PublicReads();
  constructor(
    private db: Db,
    private fast: FastScoreService,
  ) {}
  @Get('health') health() {
    return this.reads.read('health', 1000, async () => {
      try {
        await Promise.all([this.db.$queryRaw`SELECT 1`, this.fast.ping()]);
        return {
          status: 'ok',
          release: '0.19.4',
          deployment: process.env.KB_SINGLE_SITE === 'true' ? 'combined' : 'api',
        };
      } catch {
        throw new ServiceUnavailableException('Database or Redis unavailable');
      }
    });
  }
}
@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 300 }])],
  controllers: [
    RewardImageController,
    CricketDataController,
    CommentaryController,
    NotificationController,
    CommunityController,
    CricketController,
    CricketAdminController,
    Health,
    AuthController,
    MatchController,
    MatchContractController,
    PredictionController,
    LeaderboardController,
    RewardsController,
    PlatformController,
    AdminController,
  ],
  providers: [
    FastScoreService,
    SportmonksService,
    CommentaryWorker,
    NotificationWorker,
    Db,
    AuthService,
    AuthGuard,
    LiveService,
    LiveGateway,
    NativeHub,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
class AppModule {}
async function main() {
  checkConfig(process.env);
  if (isWorker()) {
    const release = await ownWorker(process.env.REDIS_URL!);
    const worker = await NestFactory.createApplicationContext(AppModule);
    process.once('SIGTERM', async () => {
      try {
        await worker.close();
        await release();
        process.exit(0);
      } catch {
        process.exit(1);
      }
    });
    return;
  }
  const app =
    await NestFactory.create<import('@nestjs/platform-express').NestExpressApplication>(
      AppModule,
    );
  if (process.env.RENDER) app.set('trust proxy', 1);
  app.useBodyParser('json', { limit: '4mb' });
  app.enableCors({
    origin: (process.env.WEB_ORIGINS || 'http://localhost:3000')
      .split(',')
      .map((s) => s.trim()),
  });
  app.enableShutdownHooks();
  if (process.env.KB_SINGLE_SITE === 'true')
    await (await import('./site')).attachSite(app);
  else
    app.use((req: any, _res: any, next: () => void) => {
      if (req.url.startsWith('/api/')) req.url = req.url.slice(4);
      next();
    });
  const db = app.get(Db);
  const adminStatus = await app.get(AuthService).provisionAdmin();
  console.info('Local administrator provisioning: ' + adminStatus);
  if (cricketMode() === 'demo')
    for (const reward of [
      {
        id: 'demo-jersey',
        name: 'Krikbuzz Jersey',
        description: 'Demo catalogue item • fulfillment is manual',
        cost: 100,
        stock: 20,
      },
      {
        id: 'demo-cap',
        name: 'Cricket Cap',
        description: 'Demo catalogue item • fulfillment is manual',
        cost: 50,
        stock: 30,
      },
    ])
      await db.reward.upsert({ where: { id: reward.id }, create: reward, update: {} });
  await app.init();
  app.get(NativeHub).attach(app.getHttpServer());
  await app.listen(Number(process.env.PORT || 4000), '0.0.0.0');
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
