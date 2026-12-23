import {
  ConflictException,
  ForbiddenException,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { MEMBER_DEFAULT_PERMISSIONS } from '../../common/permissions';
import { InjectPrisma } from '../../common/decorators';
import type { Prisma } from '../../common/prisma.module';
import { DEFAULT_CATEGORIES } from './default-categories';

const BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(
    @InjectPrisma() private readonly prisma: Prisma,
    private readonly jwt: JwtService,
  ) {}

  onModuleInit() {
    // Housekeeping: purge dead refresh tokens (expired or revoked) daily.
    // unref() keeps test processes able to exit; production relies on the interval.
    // Housekeeping: purge dead refresh tokens older than a week. Recent revocations are
    // kept so rotation-replay detection can still punish a stolen token.
    const purge = () =>
      this.prisma.refreshToken
        .deleteMany({
          where: {
            createdAt: { lt: new Date(Date.now() - 7 * 86400_000) },
            OR: [{ revokedAt: { not: null } }, { expiresAt: { lt: new Date() } }],
          },
        })
        .catch(() => undefined);
    purge();
    const timer = setInterval(purge, 24 * 3600_000);
    if (typeof timer.unref === 'function') timer.unref();
  }

  /**
   * Registration provisions the whole financial foundation atomically:
   * user + personal workspace + ADMIN/MEMBER roles + membership + default categories.
   */
  async register(dto: { email: string; password: string; name: string; workspaceName?: string; phone?: string; ip?: string }) {
    const email = dto.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('Email already registered');

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email, passwordHash, name: dto.name, phone: dto.phone },
      });

      const workspace = await tx.workspace.create({
        data: { name: dto.workspaceName ?? `${dto.name}'s finances`, ownerId: user.id },
      });

      const admin = await tx.role.create({
        data: {
          workspaceId: workspace.id,
          name: 'Admin',
          isSystem: true,
          permissions: { create: [{ permission: '*' }] },
        },
      });

      await tx.role.create({
        data: {
          workspaceId: workspace.id,
          name: 'Member',
          isSystem: true,
          permissions: { create: MEMBER_DEFAULT_PERMISSIONS.map((permission) => ({ permission })) },
        },
      });

      await tx.workspaceMember.create({
        data: { workspaceId: workspace.id, userId: user.id, roleId: admin.id, status: 'ACTIVE' },
      });

      await tx.category.createMany({
        data: DEFAULT_CATEGORIES.map((c) => ({ ...c, workspaceId: workspace.id })),
      });

      await tx.auditLog.create({
        data: { workspaceId: workspace.id, userId: user.id, entity: 'User', entityId: user.id, action: 'CREATE' },
      });

      return { user: { id: user.id, email: user.email, name: user.name }, workspaceId: workspace.id };
    });

    return { ...result, ...(await this.issueTokens(result.user.id)) };
  }

  async login(dto: { email: string; password: string; userAgent?: string; ip?: string }) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (!user || !user.isActive || user.deletedAt) throw new UnauthorizedException('Invalid credentials');
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid credentials');
    return {
      user: { id: user.id, email: user.email, name: user.name },
      ...(await this.issueTokens(user.id, dto.userAgent, dto.ip)),
    };
  }

  /** Rotation: each refresh consumes the old token and issues a new pair. */
  async refresh(rawToken: string) {
    const tokenHash = this.hash(rawToken);
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      // Possible token replay: revoke the user's whole session family.
      if (stored) {
        await this.prisma.refreshToken.updateMany({
          where: { userId: stored.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      throw new UnauthorizedException('Refresh token invalid');
    }
    await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
    const user = await this.prisma.user.findUnique({ where: { id: stored.userId } });
    if (!user?.isActive) throw new ForbiddenException('Account disabled');
    return this.issueTokens(stored.userId, stored.userAgent, stored.ip);
  }

  async logout(rawToken: string) {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: this.hash(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  private async issueTokens(userId: string, userAgent?: string | null, ip?: string | null) {
    const accessToken = await this.jwt.signAsync(
      { sub: userId, typ: 'access' },
      {
        secret: process.env.JWT_ACCESS_SECRET ?? 'dev-only-secret',
        expiresIn: process.env.JWT_ACCESS_TTL ?? '15m',
      },
    );
    const refreshToken = randomBytes(48).toString('hex');
    const days = Number(process.env.JWT_REFRESH_TTL_DAYS ?? 30);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.hash(refreshToken),
        expiresAt: new Date(Date.now() + days * 86400_000),
        userAgent,
        ip,
      },
    });
    return { accessToken, refreshToken };
  }

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
