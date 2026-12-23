import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { toPaise, percentOf, serializeMoney } from '../../common/money';
import { InjectPrisma } from '../../common/decorators';
import type { Prisma } from '../../common/prisma.module';

/** "2026-12" for MONTHLY, ISO week for WEEKLY, "2026" for ANNUAL. */
function periodKey(period: string, d = new Date()): string {
  if (period === 'ANNUAL') return String(d.getUTCFullYear());
  if (period === 'WEEKLY') {
    const oneJan = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((d.getTime() - oneJan.getTime()) / 86400_000 + oneJan.getUTCDay() + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
  }
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function periodBounds(period: string, d = new Date()): { from: Date; to: Date; daysLeft: number; daysTotal: number } {
  const now = d;
  if (period === 'ANNUAL') {
    const from = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    const to = new Date(Date.UTC(now.getUTCFullYear() + 1, 0, 1));
    return bounds(from, to, now);
  }
  if (period === 'WEEKLY') {
    const day = (now.getUTCDay() + 6) % 7; // Monday start
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day));
    const to = new Date(from.getTime() + 7 * 86400_000);
    return bounds(from, to, now);
  }
  if (period === 'ONE_TIME') {
    return { from: new Date(0), to: new Date(Date.UTC(2999, 0, 1)), daysLeft: 0, daysTotal: 0 };
  }
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return bounds(from, to, now);
}

function bounds(from: Date, to: Date, now: Date) {
  const daysTotal = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400_000));
  const daysLeft = Math.max(0, Math.ceil((to.getTime() - now.getTime()) / 86400_000));
  return { from, to, daysLeft, daysTotal };
}

@Injectable()
export class BudgetsService {
  constructor(@InjectPrisma() private readonly prisma: Prisma) {}

  async create(workspaceId: string, dto: { name: string; amount: string; categoryId?: string; period?: string; thresholdPcts?: number[] }) {
    const amount = toPaise(dto.amount);
    if (amount <= 0n) throw new BadRequestException('Budget amount must be positive');
    return serializeMoney(
      await this.prisma.budget.create({
        data: {
          workspaceId,
          name: dto.name,
          amountPaise: amount,
          categoryId: dto.categoryId || null,
          period: dto.period ?? 'MONTHLY',
          thresholdPcts: dto.thresholdPcts ?? [50, 75, 90, 100],
        },
      }),
    );
  }

  async remove(workspaceId: string, id: string) {
    const b = await this.prisma.budget.findFirst({ where: { id, workspaceId, deletedAt: null } });
    if (!b) throw new NotFoundException('Budget not found');
    return serializeMoney(await this.prisma.budget.update({ where: { id }, data: { deletedAt: new Date() } }));
  }

  /**
   * Live status per budget: spent is computed from POSTED EXPENSE transactions
   * (transfers/reversals excluded by kind) within the period bounds.
   * Crossing a threshold fires a deduped notification to all active members.
   */
  async status(workspaceId: string) {
    const budgets = await this.prisma.budget.findMany({
      where: { workspaceId, deletedAt: null },
    });
    const cats = await this.prisma.category.findMany({
      where: { workspaceId },
      select: { id: true, name: true, color: true },
    });
    const results = [];
    for (const b of budgets) {
      const cat = cats.find((c) => c.id === b.categoryId);
      const { from, to, daysLeft, daysTotal } = periodBounds(b.period);
      const spentAgg = await this.prisma.transaction.aggregate({
        _sum: { amountPaise: true },
        where: {
          workspaceId, deletedAt: null, status: 'POSTED', kind: 'EXPENSE',
          occurredAt: { gte: from, lt: to },
          ...(b.categoryId ? { categoryId: b.categoryId } : {}),
        },
      });
      const spent = spentAgg._sum.amountPaise ?? 0n;
      const pct = percentOf(spent, b.amountPaise);
      const remaining = b.amountPaise - spent;
      const dailyRecommend = daysLeft > 0 ? remaining / BigInt(daysLeft) : 0n;
      const daysUsed = Math.max(1, daysTotal - daysLeft);
      const projected = daysTotal > 0 ? (spent / BigInt(daysUsed)) * BigInt(daysTotal) : spent;

      await this.fireThresholdAlerts(b, periodKey(b.period), pct);

      results.push({
        id: b.id, name: b.name, period: b.period, categoryId: b.categoryId,
        categoryName: cat?.name ?? 'All expenses',
        color: cat?.color ?? '#94A3B8',
        amountPaise: b.amountPaise, spentPaise: spent, remainingPaise: remaining,
        pct, dailyRecommendPaise: dailyRecommend > 0n ? dailyRecommend : 0n, projectedPaise: projected,
        thresholds: b.thresholdPcts,
      });
    }
    return JSON.parse(JSON.stringify(results, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
  }

  private async fireThresholdAlerts(
    b: { id: string; workspaceId: string; name: string; period: string; thresholdPcts: number[]; amountPaise: bigint },
    pKey: string,
    pct: number,
  ) {
    const crossed = b.thresholdPcts.filter((p) => pct >= p);
    for (const threshold of crossed) {
      const created = await this.prisma.budgetAlert
        .create({ data: { budgetId: b.id, workspaceId: b.workspaceId, periodKey: pKey, thresholdPct: threshold } })
        .then(() => true)
        .catch(() => false); // unique constraint = already fired this period
      if (!created) continue;

      const members = await this.prisma.workspaceMember.findMany({
        where: { workspaceId: b.workspaceId, status: 'ACTIVE' },
        select: { userId: true },
      });
      const label = threshold >= 100 ? 'Budget exceeded' : `Budget at ${threshold}%`;
      await this.prisma.notification.createMany({
        data: members.map((m) => ({
          userId: m.userId,
          workspaceId: b.workspaceId,
          kind: 'budget.threshold',
          title: `${label}: ${b.name}`,
          body: `${pct}% of the ${b.period.toLowerCase()} budget has been used.`,
          deepLink: '/budgets',
        })),
      });
    }
  }
}
