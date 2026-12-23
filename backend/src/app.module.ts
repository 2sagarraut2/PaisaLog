import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './common/prisma.module';
import { JwtAuthGuard } from './modules/auth/jwt-auth.guard';
import { AuthModule } from './modules/auth/auth.module';
import { WorkspacesModule } from './modules/workspaces/workspaces.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { TransactionsModule } from './modules/transactions/transactions.module';
import { FinanceModule } from './modules/finance/finance.module';
import { ReportsModule } from './modules/reports/reports.module';
import { AiModule } from './modules/ai/ai.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        // Global: 300 req/min/IP by default; tighter @Throttle on auth routes.
        // THROTTLE_LIMIT is only raised for deliberate load tests, never in prod.
        throttlers: [{ ttl: 60_000, limit: Number(cfg.get('THROTTLE_LIMIT', 300)) }],
      }),
    }),
    PrismaModule,
    AuthModule,
    WorkspacesModule,
    AccountsModule,
    CategoriesModule,
    TransactionsModule,
    FinanceModule,
    ReportsModule,
    AiModule,
  ],
  providers: [
    // Order matters: rate-limit first, then auth (global-by-default; @Public() opts out).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
