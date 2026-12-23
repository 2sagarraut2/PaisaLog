import { Module } from '@nestjs/common';
import { TransactionsModule } from '../transactions/transactions.module';
import { FinanceController, NotificationsController } from './finance.controller';
import { BudgetsService } from '../budgets/budgets.service';
import { RecurringService } from '../recurring/recurring.service';
import { GoalsService, NotificationsService } from '../goals/goals.service';

@Module({
  imports: [TransactionsModule],
  controllers: [FinanceController, NotificationsController],
  providers: [BudgetsService, RecurringService, GoalsService, NotificationsService],
})
export class FinanceModule {}
