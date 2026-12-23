import { Global, Module } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

export const PRISMA = 'PRISMA';

const prisma = new PrismaClient();

@Global()
@Module({
  providers: [{ provide: PRISMA, useValue: prisma }],
  exports: [PRISMA],
})
export class PrismaModule {}

export type { PrismaClient };
export type Prisma = PrismaClient;
