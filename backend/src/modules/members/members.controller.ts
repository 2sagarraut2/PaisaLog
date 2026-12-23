import { Body, Controller, Get, Param, Patch, Post, Delete, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsIn, IsOptional, IsString, Length } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WorkspaceAccessGuard, RequirePermissions } from '../../common/workspace-access.guard';
import { CurrentUser } from '../../common/decorators';
import { MembersService } from './members.service';

class InviteDto {
  @IsEmail() email!: string;
  @IsOptional() @IsString() @Length(2, 40) role?: string;
}
class AcceptDto {
  @IsString() @Length(10, 100) token!: string;
}
class SetRoleDto {
  @IsString() roleId!: string;
}
class SetStatusDto {
  @IsIn(['ACTIVE', 'DEACTIVATED']) status!: 'ACTIVE' | 'DEACTIVATED';
}
class SetPermissionsDto {
  @IsString({ each: true }) permissions!: string[];
}

@ApiTags('members')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@Controller('v1/workspaces/:workspaceId')
export class MembersController {
  constructor(private readonly service: MembersService) {}

  @RequirePermissions('users:invite')
  @Get('members')
  list(@Param('workspaceId') workspaceId: string) {
    return this.service.listMembers(workspaceId);
  }

  @RequirePermissions('users:invite')
  @Post('members/invite')
  invite(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: { userId: string },
    @Body() dto: InviteDto,
  ) {
    return this.service.invite(workspaceId, user.userId, dto.email, dto.role);
  }

  @RequirePermissions('users:invite')
  @Delete('members/invitations/:invitationId')
  revoke(@Param('workspaceId') workspaceId: string, @Param('invitationId') invitationId: string) {
    return this.service.revokeInvitation(workspaceId, invitationId);
  }

  @RequirePermissions('users:manage')
  @Patch('members/:memberId/role')
  setRole(@Param('workspaceId') workspaceId: string, @Param('memberId') memberId: string, @Body() dto: SetRoleDto) {
    return this.service.setMemberRole(workspaceId, memberId, dto.roleId);
  }

  @RequirePermissions('users:manage')
  @Patch('members/:memberId/status')
  setStatus(@Param('workspaceId') workspaceId: string, @Param('memberId') memberId: string, @Body() dto: SetStatusDto) {
    return this.service.setMemberStatus(workspaceId, memberId, dto.status);
  }

  @RequirePermissions('users:invite')
  @Get('roles')
  roles(@Param('workspaceId') workspaceId: string) {
    return this.service.listRoles(workspaceId);
  }

  @RequirePermissions('roles:manage')
  @Patch('roles/:roleId/permissions')
  setPermissions(
    @Param('workspaceId') workspaceId: string,
    @Param('roleId') roleId: string,
    @Body() dto: SetPermissionsDto,
  ) {
    return this.service.setRolePermissions(workspaceId, roleId, dto.permissions);
  }
}

/** User-facing invitation routes (no workspace param — JWT only). */
@ApiTags('members')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('v1/invitations')
export class InvitationsController {
  constructor(private readonly service: MembersService) {}

  @Get('mine')
  mine(@CurrentUser() user: { userId: string }) {
    return this.service.invitationsForUser(user.userId);
  }

  @Post('accept')
  accept(@CurrentUser() user: { userId: string }, @Body() dto: AcceptDto) {
    return this.service.accept(user.userId, dto.token);
  }
}
