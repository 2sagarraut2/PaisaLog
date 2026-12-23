import { Injectable, NotFoundException } from '@nestjs/common';
import { toPaise, serializeMoney } from '../../common/money';
import { InjectPrisma } from '../../common/decorators';
import type { Prisma } from '../../common/prisma.module';

@Injectable()
export class GoalsService {
  constructor(@InjectPrisma() private readonly prisma: Prisma) {}

  async create(workspaceId: string, dto: { name: string; target: string; deadline?: string }) {
    return serializeMoney(
      await this.prisma.savingsGoal.create({
        data: {
          workspaceId,
          name: dto.name,
          targetPaise: toPaise(dto.target),
          deadline: dto.deadline ? new Date(dto.deadline) : null,
        },
      }),
    );
  }

  async list(workspaceId: string) {
    const goals = await this.prisma.savingsGoal.findMany({
      where: { workspaceId, archivedAt: null },
      include: { contributions: true },
      orderBy: { createdAt: 'asc' },
    });
    return goals.map((g) => {
      const saved = g.contributions.reduce((s, c) => s + c.amountPaise, 0n);
      return JSON.parse(JSON.stringify(
        { ...g, savedPaise: saved, pct: g.targetPaise > 0n ? Number((saved * 100n) / g.targetPaise) : 0 },
        (_k, v) => (typeof v === 'bigint' ? v.toString() : v),
      ));
    });
  }

  async contribute(workspaceId: string, goalId: string, dto: { amount: string; note?: string }) {
    const goal = await this.prisma.savingsGoal.findFirst({ where: { id: goalId, workspaceId, archivedAt: null } });
    if (!goal) throw new NotFoundException('Goal not found');
    await this.prisma.goalContribution.create({
      data: { goalId, amountPaise: toPaise(dto.amount), note: dto.note },
    });
    return this.list(workspaceId);
  }
}

@Injectable()
export class NotificationsService {
  constructor(@InjectPrisma() private readonly prisma: Prisma) {}

  listMine(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async markRead(userId: string, id: string) {
    const n = await this.prisma.notification.findFirst({ where: { id, userId } });
    if (!n) throw new NotFoundException('Notification not found');
    return this.prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
  }
}
