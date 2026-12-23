import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectPrisma } from './decorators';
import type { Prisma } from './prisma.module';
import type { Permission } from './permissions';

export const PERMISSIONS_KEY = 'required_permissions';

/** Require specific workspace permissions for the caller's membership in :workspaceId. */
export const RequirePermissions = (...perms: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, perms);

export interface AuthUser {
  userId: string;
  /** workspaceId -> permission set, built by the guard for the request */
}

@Injectable()
export class WorkspaceAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectPrisma() private readonly prisma: Prisma,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const user = req.user;
    if (!user?.userId) throw new UnauthorizedException();

    const workspaceId = req.params.workspaceId ?? req.body?.workspaceId;
    if (!workspaceId) throw new ForbiddenException('workspaceId required');

    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: user.userId } },
      include: { role: { include: { permissions: true } } },
    });
    if (!member || member.status !== 'ACTIVE') {
      throw new NotFoundException('Workspace membership not found');
    }

    const perms = new Set<string>(member.role.permissions.map((p) => p.permission));
    req.workspace = {
      workspaceId,
      memberId: member.id,
      roleId: member.roleId,
      permissions: perms,
    };

    const required: Permission[] =
      this.reflector.getAllAndOverride(PERMISSIONS_KEY, [ctx.getHandler(), ctx.getClass()]) ?? [];
    if (!perms.has('*') && !required.every((p) => perms.has(p))) {
      throw new ForbiddenException('Insufficient permissions');
    }
    return true;
  }
}
