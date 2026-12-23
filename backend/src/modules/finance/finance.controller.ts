import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WorkspaceAccessGuard, RequirePermissions } from '../../common/workspace-access.guard';
import { CurrentUser } from '../../common/decorators';
import { BudgetsService } from '../budgets/budgets.service';
import { RecurringService } from '../recurring/recurring.service';
import { GoalsService, NotificationsService } from '../goals/goals.service';

class CreateBudgetDto {
  @IsString() @Length(1, 60) name!: string;
  @IsString() amount!: string;
  @IsOptional() @IsString() categoryId?: string;
  @IsOptional() @IsIn(['MONTHLY', 'WEEKLY', 'ANNUAL', 'ONE_TIME']) period?: string;
  @IsOptional() @IsIn([25, 50, 75, 90, 100], { each: true }) thresholdPcts?: number[];
}

class CreateRuleDto {
  @IsIn(['EXPENSE', 'INCOME', 'TRANSFER']) kind!: 'EXPENSE' | 'INCOME' | 'TRANSFER';
  @IsString() @Length(1, 80) title!: string;
  @IsString() amount!: string;
  @IsString() accountId!: string;
  @IsOptional() @IsString() toAccountId?: string;
  @IsOptional() @IsString() categoryId?: string;
  @IsOptional() @IsIn(['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUALLY']) frequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUALLY';
  @IsString() nextRunAt!: string;
  @IsOptional() @IsString() endDate?: string;
  @IsOptional() autoPost?: boolean;
}

class CreateGoalDto {
  @IsString() @Length(1, 60) name!: string;
  @IsString() target!: string;
  @IsOptional() @IsString() deadline?: string;
}

class ContributeDto {
  @IsString() amount!: string;
  @IsOptional() @IsString() @Length(0, 120) note?: string;
}

@ApiTags('finance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@Controller('v1/workspaces/:workspaceId')
export class FinanceController {
  constructor(
    private readonly budgets: BudgetsService,
    private readonly recurring: RecurringService,
    private readonly goals: GoalsService,
  ) {}

  // Budgets
  @RequirePermissions('budgets:manage')
  @Post('budgets')
  createBudget(@Param('workspaceId') ws: string, @Body() dto: CreateBudgetDto) {
    return this.budgets.create(ws, dto);
  }

  @RequirePermissions('budgets:view')
  @Get('budgets/status')
  budgetStatus(@Param('workspaceId') ws: string) {
    return this.budgets.status(ws);
  }

  @RequirePermissions('budgets:manage')
  @Delete('budgets/:id')
  removeBudget(@Param('workspaceId') ws: string, @Param('id') id: string) {
    return this.budgets.remove(ws, id);
  }

  // Recurring
  @RequirePermissions('transactions:create')
  @Post('recurring')
  createRule(
    @Param('workspaceId') ws: string,
    @CurrentUser() user: { userId: string },
    @Body() dto: CreateRuleDto,
  ) {
    return this.recurring.createRule(ws, user.userId, dto);
  }

  @RequirePermissions('transactions:view')
  @Get('recurring')
  listRules(@Param('workspaceId') ws: string) {
    return this.recurring.list(ws);
  }

  @RequirePermissions('transactions:create')
  @Post('recurring/run')
  runDue(@Param('workspaceId') ws: string, @CurrentUser() user: { userId: string }) {
    return this.recurring.runDue(ws, user.userId);
  }

  @RequirePermissions('transactions:create')
  @Delete('recurring/:id')
  removeRule(@Param('workspaceId') ws: string, @Param('id') id: string) {
    return this.recurring.removeRule(ws, id);
  }

  // Goals
  @RequirePermissions('transactions:create')
  @Post('goals')
  createGoal(@Param('workspaceId') ws: string, @Body() dto: CreateGoalDto) {
    return this.goals.create(ws, dto);
  }

  @RequirePermissions('transactions:view')
  @Get('goals')
  listGoals(@Param('workspaceId') ws: string) {
    return this.goals.list(ws);
  }

  @RequirePermissions('transactions:create')
  @Post('goals/:id/contribute')
  contribute(@Param('workspaceId') ws: string, @Param('id') id: string, @Body() dto: ContributeDto) {
    return this.goals.contribute(ws, id, dto);
  }
}

@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('v1/notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  mine(@CurrentUser() user: { userId: string }) {
    return this.service.listMine(user.userId);
  }

  @Patch(':id/read')
  read(@CurrentUser() user: { userId: string }, @Param('id') id: string) {
    return this.service.markRead(user.userId, id);
  }
}
