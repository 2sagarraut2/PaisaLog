import { Controller, Get, Header, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WorkspaceAccessGuard, RequirePermissions } from '../../common/workspace-access.guard';
import { UseGuards } from '@nestjs/common';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@Controller('v1/workspaces/:workspaceId')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @RequirePermissions('reports:view')
  @Get('reports/series')
  series(@Param('workspaceId') ws: string, @Query('months') months?: string) {
    return this.service.series(ws, months ? Number(months) : 6);
  }

  @RequirePermissions('reports:view')
  @Get('reports/by-category')
  byCategory(
    @Param('workspaceId') ws: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('kind') kind?: 'EXPENSE' | 'INCOME',
  ) {
    return this.service.byCategory(ws, { from, to, kind });
  }

  /** Excel-compatible CSV download (UTF-8 BOM). */
  @RequirePermissions('reports:export')
  @Get('export/transactions.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async csv(
    @Param('workspaceId') ws: string,
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('kind') kind?: string,
    @Query('accountId') accountId?: string,
    @Query('categoryId') categoryId?: string,
  ) {
    const body = await this.service.csv(ws, { from, to, kind, accountId, categoryId });
    res.setHeader('Content-Disposition', `attachment; filename="paisalog-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(body);
  }
}
