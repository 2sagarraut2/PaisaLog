import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WorkspaceAccessGuard, RequirePermissions } from '../../common/workspace-access.guard';
import { AiService } from './ai.service';

class ParseDto {
  @IsString() @IsNotEmpty() @MaxLength(500) text!: string;
}
class ReceiptDto {
  @IsString() @IsNotEmpty() @MaxLength(8_000_000) imageBase64!: string;
  @IsOptional() @IsString() @MaxLength(60) mimeType?: string;
}

@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@Controller('v1/workspaces/:workspaceId')
export class AiController {
  constructor(private readonly service: AiService) {}

  /** Parse-only: returns a proposal for the user to CONFIRM; never writes. */
  @RequirePermissions('transactions:create')
  @Post('ai/parse')
  parse(@Param('workspaceId') ws: string, @Body() dto: ParseDto) {
    return this.service.parse(ws, dto.text);
  }

  /** Receipt intake front door; OCR adapter plugs in via OCR_PROVIDER (501 until configured). */
  @RequirePermissions('transactions:create')
  @Post('ai/receipt')
  receipt(@Param('workspaceId') ws: string, @Body() dto: ReceiptDto) {
    return this.service.receipt(ws, dto.imageBase64, dto.mimeType);
  }
}
