import { BadRequestException, Injectable } from '@nestjs/common';
import { serializeMoney, fromPaise } from '../../common/money';
import { InjectPrisma } from '../../common/decorators';
import type { Prisma } from '../../common/prisma.module';

type Range = { from: Date; to: Date };

function parseRange(q: { from?: string; to?: string }, defaultsDays = 31): Range {
  const to = q.to ? new Date(q.to) : new Date();
  const from = q.from ? new Date(q.from) : new Date(to.getTime() - defaultsDays * 86400_000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
    throw new BadRequestException('Invalid from/to range');
  }
  return { from, to };
}

@Injectable()
export class ReportsService {
  constructor(@InjectPrisma() private readonly prisma: Prisma) {}

  /** Monthly income/expense/net buckets for the last `months` calendar months (UTC). */
  async series(workspaceId: string, months = 6) {
    const n = Math.min(24, Math.max(2, Number(months) || 6));
    const now = new Date();
    const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1), 1));

    const rows = await this.prisma.$queryRawUnsafe<Array<{ month: Date; kind: string; total: bigint }>>(
      `SELECT date_trunc('month', "occurredAt") AS month,
              kind::text AS kind,
              COALESCE(SUM("amountPaise"), 0)::int8 AS total
         FROM "Transaction"
        WHERE "workspaceId" = $1
          AND "deletedAt" IS NULL
          AND status = 'POSTED'
          AND kind IN ('EXPENSE', 'INCOME')
          AND "occurredAt" >= $2
        GROUP BY 1, 2
        ORDER BY 1`,
      workspaceId,
      since,
    );

    const buckets = new Map<string, { income: bigint; expense: bigint }>();
    for (let i = 0; i < n; i++) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1) + i, 1));
      buckets.set(monthKey(d), { income: 0n, expense: 0n });
    }
    for (const r of rows) {
      const key = monthKey(r.month);
      const b = buckets.get(key);
      if (!b) continue;
      if (r.kind === 'INCOME') b.income += r.total;
      else b.expense += r.total;
    }

    return serializeMoney(
      [...buckets.entries()].map(([month, b]) => ({
        month, // "2026-12"
        incomePaise: b.income,
        expensePaise: b.expense,
        netPaise: b.income - b.expense,
      })),
    );
  }

  /** Category totals for a range + kind, with share percentages of the period total. */
  async byCategory(workspaceId: string, q: { from?: string; to?: string; kind?: 'EXPENSE' | 'INCOME' }) {
    const kind = q.kind === 'INCOME' ? 'INCOME' : 'EXPENSE';
    const { from, to } = parseRange(q);
    const grouped = await this.prisma.transaction.groupBy({
      by: ['categoryId'],
      where: { workspaceId, deletedAt: null, status: 'POSTED', kind, occurredAt: { gte: from, lt: to } },
      _sum: { amountPaise: true },
    });
    const cats = await this.prisma.category.findMany({
      where: { id: { in: grouped.map((g) => g.categoryId!).filter(Boolean) } },
    });
    const total = grouped.reduce((s, g) => s + (g._sum.amountPaise ?? 0n), 0n);
    return serializeMoney(
      grouped
        .map((g) => ({
          categoryId: g.categoryId,
          name: cats.find((c) => c.id === g.categoryId)?.name ?? 'Uncategorized',
          color: cats.find((c) => c.id === g.categoryId)?.color ?? '#94A3B8',
          amountPaise: g._sum.amountPaise ?? 0n,
          pct: total > 0n ? Number(((g._sum.amountPaise ?? 0n) * 100n) / total) : 0,
        }))
        .sort((a, b) => Number(b.amountPaise - a.amountPaise)),
    );
  }

  /**
   * Synchronous CSV export (Excel-compatible UTF-8 with BOM). Filters mirror the
   * transactions list endpoint. Large-range background jobs can reuse this row mapper.
   */
  async csv(workspaceId: string, q: { from?: string; to?: string; kind?: string; accountId?: string; categoryId?: string }) {
    const { from, to } = parseRange(q, 366);
    const where: Record<string, unknown> = {
      workspaceId,
      deletedAt: null,
      occurredAt: { gte: from, lt: to },
    };
    if (q.kind && ['EXPENSE', 'INCOME', 'TRANSFER', 'REVERSAL'].includes(q.kind)) where.kind = q.kind;
    if (q.accountId) where.legs = { some: { accountId: q.accountId } };
    if (q.categoryId) where.categoryId = q.categoryId;

    const [txns, accounts] = await Promise.all([
      this.prisma.transaction.findMany({
        where: where as never,
        orderBy: { occurredAt: 'asc' },
        include: { legs: true, category: { select: { name: true } } },
      }),
      this.prisma.account.findMany({ select: { id: true, name: true } }),
    ]);
    const accName = new Map(accounts.map((a) => [a.id, a.name]));

    const header = ['Date', 'Kind', 'Title', 'Category', 'Accounts', 'Amount', 'Status'];
    const lines = [header.join(',')];
    for (const tx of txns) {
      const accts = tx.legs.map((l) => accName.get(l.accountId) ?? l.accountId).join(' | ');
      lines.push(
        [
          tx.occurredAt.toISOString().slice(0, 10),
          tx.kind,
          csvCell(tx.title),
          csvCell(tx.category?.name ?? ''),
          csvCell(accts),
          fromPaise(tx.amountPaise),
          tx.status,
        ].join(','),
      );
    }
    return '\uFEFF' + lines.join('\r\n');
  }
}

function monthKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function csvCell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
