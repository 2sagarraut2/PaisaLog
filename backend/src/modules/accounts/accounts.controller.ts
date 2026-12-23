import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WorkspaceAccessGuard, RequirePermissions } from '../../common/workspace-access.guard';
import { CurrentUser } from '../../common/decorators';
import { AccountsService, UpsertAccountDto } from './accounts.service';

@ApiTags('accounts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@Controller('v1/workspaces/:workspaceId/accounts')
export class AccountsController {
  constructor(private readonly service: AccountsService) {}

  @RequirePermissions('accounts:create')
  @Post()
  create(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: { userId: string },
    @Body() dto: UpsertAccountDto,
  ) {
    return this.service.create(workspaceId, user.userId, dto);
  }

  @RequirePermissions('accounts:view')
  @Get()
  list(@Param('workspaceId') workspaceId: string, @Query('includeArchived') archived?: string) {
    return this.service.list(workspaceId, archived === 'true');
  }

  @RequirePermissions('accounts:edit')
  @Patch(':id')
  update(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() user: { userId: string },
    @Body() dto: Partial<UpsertAccountDto>,
  ) {
    return this.service.update(workspaceId, user.userId, id, dto);
  }

  @RequirePermissions('accounts:archive')
  @Delete(':id')
  archive(
    @Param('workspaceId') workspaceId: string,
    @Param('id') id: string,
    @CurrentUser() user: { userId: string },
  ) {
    return this.service.archive(workspaceId, user.userId, id);
  }
}
