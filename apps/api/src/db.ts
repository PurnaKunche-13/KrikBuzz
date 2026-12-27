import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';
const { runtimeDatabaseUrl } = require('../scripts/database-urls.cjs') as {
  runtimeDatabaseUrl: (value: string) => string;
};
@Injectable()
export class Db extends PrismaClient implements OnModuleDestroy {
  constructor() {
    const value = process.env.DATABASE_URL;
    super(value ? { datasourceUrl: runtimeDatabaseUrl(value) } : undefined);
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
