import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';
@Injectable()
export class Db extends PrismaClient implements OnModuleDestroy, OnModuleInit {
  async onModuleInit() {
    await this.waitUntilReady();
  }
  async waitUntilReady() {
    for (let attempt = 0; ; attempt++) {
      try { await this.$connect(); await this.$queryRaw`SELECT 1`; return; }
      catch (error) {
        const code = (error as { code?: string; errorCode?: string }).code || (error as { errorCode?: string }).errorCode;
        if (attempt >= 5 || (code && !["P1001", "P1002", "P1017", "P2024", "P2037"].includes(code))) throw error;
        await new Promise(resolve => setTimeout(resolve, Math.min(1000 * 2 ** attempt, 16000)));
      }
    }
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
export async function lockMatch(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Match" WHERE id=${id} FOR UPDATE`;
}
export async function lockUser(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id=${id} FOR UPDATE`;
}
