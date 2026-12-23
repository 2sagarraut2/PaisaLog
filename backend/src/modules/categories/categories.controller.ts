import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WorkspaceAccessGuard, RequirePermissions } from '../../common/workspace-access.guard';
import { CategoriesService } from './categories.service';

@ApiTags('categories')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@Controller('v1/workspaces/:workspaceId/categories')
export class CategoriesController {
  constructor(private readonly service: CategoriesService) {}

  // All members can read categories; managing them is an admin permission.
  @RequirePermissions('transactions:view')
  @Get()
  list(@Param('workspaceId') workspaceId: string, @Query('type') type?: 'EXPENSE' | 'INCOME') {
    return this.service.list(workspaceId, type);
  }

  @RequirePermissions('categories:manage')
  @Post()
  create(
    @Param('workspaceId') workspaceId: string,
    @Body() dto: { name: string; type: 'EXPENSE' | 'INCOME'; icon?: string; color?: string; parentId?: string },
  ) {
    return this.service.create(workspaceId, dto);
  }

  @RequirePermissions('categories:manage')
  @Delete(':id')
  deactivate(@Param('workspaceId') workspaceId: string, @Param('id') id: string) {
    return this.service.deactivate(workspaceId, id);
  }
}
