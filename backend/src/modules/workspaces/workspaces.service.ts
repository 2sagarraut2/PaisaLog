import { Injectable } from '@nestjs/common';
import { serializeMoney } from '../../common/money';
import { creditSummaryFor } from '../accounts/accounts.service';
import { InjectPrisma } from '../../common/decorators';
import type { Prisma } from '../../common/prisma.module';

@Injectable()
export class WorkspacesService {
  constructor(@InjectPrisma() private readonly prisma: Prisma) {}

  /** Workspaces the user belongs to (with their role). */
  async mine(userId: string) {
    const members = await this.prisma.workspaceMember.findMany({
      where: { userId, status: 'ACTIVE' },
      include: { workspace: true, role: { select: { id: true, name: true } } },
    });
    return members.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      currency: m.workspace.currency,
      timezone: m.workspace.timezone,
      role: m.role,
    }));
  }

  /**
   * Dashboard aggregate — the single endpoint behind the home screen.
   * Income/expense totals EXCLUDE transfers and reversals by kind.
   */
  async summary(workspaceId: string, monthStart: Date, monthEnd: Date) {
    const [accounts, totals, categoryTotals, recent] = await Promise.all([
      this.prisma.account.findMany({
        where: { workspaceId, deletedAt: null, status: 'ACTIVE' },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.transaction.groupBy({
        by: ['kind'],
        where: {
          workspaceId,
          deletedAt: null,
          status: 'POSTED',
          kind: { in: ['EXPENSE', 'INCOME'] },
          occurredAt: { gte: monthStart, lt: monthEnd },
        },
        _sum: { amountPaise: true },
      }),
      this.prisma.transaction.groupBy({
        by: ['categoryId'],
        where: {
          workspaceId,
          deletedAt: null,
          status: 'POSTED',
          kind: 'EXPENSE',
          occurredAt: { gte: monthStart, lt: monthEnd },
        },
        _sum: { amountPaise: true },
      }),
      this.prisma.transaction.findMany({
        where: { workspaceId, deletedAt: null },
        orderBy: { occurredAt: 'desc' },
        take: 10,
        include: { category: { select: { name: true, color: true, icon: true } }, legs: true },
      }),
    ]);

    const totalBalance = accounts.reduce((s, a) => s + a.currentBalance, 0n);
    const creditEnriched = await Promise.all(
      accounts.map(async (a) =>
        a.type === 'CREDIT_CARD' ? { ...a, credit: await creditSummaryFor(this.prisma, workspaceId, a) } : a,
      ),
    );
    const income = totals.find((t) => t.kind === 'INCOME')?._sum.amountPaise ?? 0n;
    const expense = totals.find((t) => t.kind === 'EXPENSE')?._sum.amountPaise ?? 0n;

    const categories = await this.prisma.category.findMany({
      where: { id: { in: categoryTotals.map((c) => c.categoryId!).filter(Boolean) } },
    });
    const byCategory = categoryTotals
      .map((c) => ({
        categoryId: c.categoryId,
        name: categories.find((k) => k.id === c.categoryId)?.name ?? 'Uncategorized',
        color: categories.find((k) => k.id === c.categoryId)?.color ?? '#94A3B8',
        amountPaise: c._sum.amountPaise ?? 0n,
      }))
      .sort((a, b) => Number(b.amountPaise - a.amountPaise));

    return serializeMoney({
      totalBalancePaise: totalBalance,
      monthIncomePaise: income,
      monthExpensePaise: expense,
      monthSavingsPaise: income - expense,
      lowBalanceAccounts: accounts.filter((a) => a.minBalance !== null && a.currentBalance < a.minBalance).map((a) => a.id),
      byCategory,
      accounts: creditEnriched,
      recent,
    });
  }
}
