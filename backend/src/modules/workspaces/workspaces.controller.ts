import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WorkspaceAccessGuard, RequirePermissions } from '../../common/workspace-access.guard';
import { CurrentUser } from '../../common/decorators';
import { WorkspacesService } from './workspaces.service';

@ApiTags('workspaces')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('v1/workspaces')
export class WorkspacesController {
  constructor(private readonly service: WorkspacesService) {}

  @Get()
  mine(@CurrentUser() user: { userId: string }) {
    return this.service.mine(user.userId);
  }

  @UseGuards(WorkspaceAccessGuard)
  @RequirePermissions('transactions:view')
  @Get(':workspaceId/summary')
  summary(@Param('workspaceId') workspaceId: string, @Query('from') from?: string, @Query('to') to?: string) {
    const now = new Date();
    const monthStart = from ? new Date(from) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const monthEnd = to ? new Date(to) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return this.service.summary(workspaceId, monthStart, monthEnd);
  }
}
