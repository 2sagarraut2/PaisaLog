import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { InjectPrisma } from '../../common/decorators';
import type { Prisma } from '../../common/prisma.module';

const INVITE_TTL_DAYS = 7;

@Injectable()
export class MembersService {
  constructor(@InjectPrisma() private readonly prisma: Prisma) {}

  async listMembers(workspaceId: string) {
    const members = await this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, email: true, name: true } }, role: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const invitations = await this.prisma.invitation.findMany({
      where: { workspaceId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });
    return { members, invitations };
  }

  /** Invite by email. Registered users become INVITED members immediately; others get a token link. */
  async invite(workspaceId: string, actorId: string, email: string, roleName = 'Member') {
    const norm = email.toLowerCase();
    const existing = await this.prisma.workspaceMember.findFirst({
      where: { workspaceId, user: { email: norm } },
    });
    if (existing) throw new ConflictException('User is already a member');

    const role = await this.prisma.role.findFirst({ where: { workspaceId, name: roleName } });
    if (!role) throw new NotFoundException(`Role "${roleName}" not found`);

    const user = await this.prisma.user.findUnique({ where: { email: norm } });

    // Expire any previous pending invite for this email in this workspace.
    await this.prisma.invitation.updateMany({
      where: { workspaceId, email: norm, status: 'PENDING' },
      data: { status: 'REVOKED' },
    });

    const invitation = await this.prisma.invitation.create({
      data: {
        workspaceId,
        email: norm,
        role: role.name,
        token: randomBytes(24).toString('hex'),
        invitedById: actorId,
        expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86400_000),
      },
    });

    if (user) {
      await this.prisma.workspaceMember.create({
        data: { workspaceId, userId: user.id, roleId: role.id, status: 'INVITED' },
      });
    }
    return { invitationId: invitation.id, token: invitation.token, expiresAt: invitation.expiresAt };
  }

  async revokeInvitation(workspaceId: string, invitationId: string) {
    const inv = await this.prisma.invitation.findFirst({ where: { id: invitationId, workspaceId } });
    if (!inv) throw new NotFoundException('Invitation not found');
    return this.prisma.invitation.update({ where: { id: invitationId }, data: { status: 'REVOKED' } });
  }

  /** Pending invitations addressed to the caller's email (any workspace). */
  async invitationsForUser(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return this.prisma.invitation.findMany({
      where: { email: user.email, status: 'PENDING', expiresAt: { gt: new Date() } },
      include: { workspace: { select: { id: true, name: true } } },
    });
  }

  /** Accept an invitation token. Email must match the invitee. */
  async accept(userId: string, token: string) {
    const inv = await this.prisma.invitation.findUnique({ where: { token } });
    if (!inv || inv.status !== 'PENDING') throw new BadRequestException('Invitation is no longer valid');
    if (inv.expiresAt < new Date()) {
      await this.prisma.invitation.update({ where: { id: inv.id }, data: { status: 'EXPIRED' } });
      throw new BadRequestException('Invitation expired');
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.email.toLowerCase() !== inv.email) {
      throw new ForbiddenException('This invitation was issued to a different email');
    }

    const member = await this.prisma.$transaction(async (tx) => {
      const role = await tx.role.findFirst({ where: { workspaceId: inv.workspaceId, name: inv.role } });
      if (!role) throw new BadRequestException('Invited role no longer exists');
      const m = await tx.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId: inv.workspaceId, userId } },
        create: { workspaceId: inv.workspaceId, userId, roleId: role.id, status: 'ACTIVE' },
        update: { status: 'ACTIVE', roleId: role.id },
      });
      await tx.invitation.update({ where: { id: inv.id }, data: { status: 'ACCEPTED' } });
      await tx.auditLog.create({
        data: { workspaceId: inv.workspaceId, userId, entity: 'WorkspaceMember', entityId: m.id, action: 'CREATE' },
      });
      return m;
    });

    return { workspaceId: inv.workspaceId, memberId: member.id };
  }

  /** Admin assigns a different role to an existing member. */
  async setMemberRole(workspaceId: string, memberId: string, roleId: string) {
    const member = await this.prisma.workspaceMember.findFirst({ where: { id: memberId, workspaceId } });
    if (!member) throw new NotFoundException('Member not found');
    const role = await this.prisma.role.findFirst({ where: { id: roleId, workspaceId } });
    if (!role) throw new NotFoundException('Role not found in this workspace');
    return this.prisma.workspaceMember.update({ where: { id: memberId }, data: { roleId } });
  }

  async setMemberStatus(workspaceId: string, memberId: string, status: 'ACTIVE' | 'DEACTIVATED') {
    const member = await this.prisma.workspaceMember.findFirst({ where: { id: memberId, workspaceId } });
    if (!member) throw new NotFoundException('Member not found');
    if (member.status === 'INVITED') throw new BadRequestException('Invited members must accept their invitation first');
    return this.prisma.workspaceMember.update({ where: { id: memberId }, data: { status } });
  }

  // ---- Roles ----

  listRoles(workspaceId: string) {
    return this.prisma.role.findMany({
      where: { workspaceId },
      include: { permissions: true, members: { select: { id: true } } },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
  }

  /** Admin-configurable granular permissions. The system Admin role always keeps '*'. */
  async setRolePermissions(workspaceId: string, roleId: string, permissions: string[]) {
    const role = await this.prisma.role.findFirst({ where: { id: roleId, workspaceId } });
    if (!role) throw new NotFoundException('Role not found');
    const clean = [...new Set(permissions.filter((p) => /^[a-z]+(:[a-z-]+){1,2}$|\*$/.test(p)))];
    if (role.isSystem && role.name === 'Admin' && !clean.includes('*')) clean.unshift('*');

    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId } }),
      this.prisma.rolePermission.createMany({
        data: clean.map((permission) => ({ roleId, permission })),
        skipDuplicates: true,
      }),
    ]);
    return this.prisma.rolePermission.findMany({ where: { roleId } });
  }
}
