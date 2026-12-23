import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WorkspaceAccessGuard, RequirePermissions } from '../../common/workspace-access.guard';
import { CurrentUser, CurrentWorkspace } from '../../common/decorators';
import { TransactionsService, CreateTransactionDto, CreateTransferDto } from './transactions.service';

@ApiTags('transactions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@Controller('v1/workspaces/:workspaceId')
export class TransactionsController {
  constructor(private readonly service: TransactionsService) {}

  @RequirePermissions('transactions:create')
  @Post('transactions')
  create(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: { userId: string },
    @Body() dto: CreateTransactionDto & { kind: 'EXPENSE' | 'INCOME' },
  ) {
    return this.service.create(workspaceId, user.userId, dto);
  }

  @RequirePermissions('transactions:transfer')
  @Post('transfers')
  transfer(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: { userId: string },
    @Body() dto: CreateTransferDto,
  ) {
    return this.service.transfer(workspaceId, user.userId, dto);
  }

  @RequirePermissions('transactions:reverse')
  @Post('transactions/:id/reverse')
  reverse(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() user: { userId: string },
  ) {
    return this.service.reverse(workspaceId, user.userId, id);
  }

  @RequirePermissions('transactions:view')
  @Get('transactions')
  list(@Param('workspaceId') workspaceId: string, @Query() q: Record<string, string>) {
    return this.service.list(workspaceId, q);
  }
}
