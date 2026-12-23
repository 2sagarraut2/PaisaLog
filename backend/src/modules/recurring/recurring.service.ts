import { BadRequestException, Injectable } from '@nestjs/common';
import { toPaise, serializeMoney } from '../../common/money';
import { InjectPrisma } from '../../common/decorators';
import type { Prisma } from '../../common/prisma.module';
import { TransactionsService } from '../transactions/transactions.service';

@Injectable()
export class RecurringService {
  constructor(
    @InjectPrisma() private readonly prisma: Prisma,
    private readonly txService: TransactionsService,
  ) {}

  async createRule(workspaceId: string, userId: string, dto: {
    kind: 'EXPENSE' | 'INCOME' | 'TRANSFER';
    title: string; amount: string; accountId: string; toAccountId?: string; categoryId?: string;
    frequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUALLY'; nextRunAt: string; endDate?: string; autoPost?: boolean;
  }) {
    const amount = toPaise(dto.amount);
    if (amount <= 0n) throw new BadRequestException('Amount must be positive');
    const next = new Date(dto.nextRunAt);
    if (Number.isNaN(next.getTime())) throw new BadRequestException('Invalid nextRunAt');
    return serializeMoney(
      await this.prisma.recurringRule.create({
        data: {
          workspaceId, kind: dto.kind, title: dto.title, amountPaise: amount,
          accountId: dto.accountId, toAccountId: dto.toAccountId || null, categoryId: dto.categoryId || null,
          frequency: dto.frequency ?? 'MONTHLY', nextRunAt: next,
          endDate: dto.endDate ? new Date(dto.endDate) : null,
          autoPost: dto.autoPost ?? true, createdById: userId,
        },
      }),
    );
  }

  async removeRule(workspaceId: string, id: string) {
    const rule = await this.prisma.recurringRule.findFirst({ where: { id, workspaceId } });
    if (rule) await this.prisma.recurringRule.update({ where: { id }, data: { active: false } });
    return { ok: true };
  }

  async list(workspaceId: string) {
    const rules = await this.prisma.recurringRule.findMany({
      where: { workspaceId, active: true },
      orderBy: { nextRunAt: 'asc' },
    });
    return serializeMoney(rules);
  }

  /**
   * Post every due rule. Duplicate-safe twice over:
   *  - @@unique([ruleId, scheduledFor]) on RecurringRun
   *  - idempotency key `rec-<ruleId>-<scheduledDate>` consumed by TransactionsService
   * In production this also runs on a BullMQ cron; the endpoint lets the app "catch up" on open.
   */
  async runDue(workspaceId: string, userId: string) {
    const now = new Date();
    const due = await this.prisma.recurringRule.findMany({
      where: { workspaceId, active: true, autoPost: true, nextRunAt: { lte: now } },
    });
    const posted = [];
    for (const rule of due) {
      const scheduledFor = rule.nextRunAt;
      const runClaim = await this.prisma.recurringRun
        .create({ data: { ruleId: rule.id, scheduledFor } })
        .then((r) => r)
        .catch(() => null); // already posted for this scheduled date
      if (!runClaim) continue;

      const paise = rule.amountPaise;
      const amountStr = `${paise / 100n}.${(paise % 100n).toString().padStart(2, '0')}`;
      let txnId: string | null = null;
      if (rule.kind === 'TRANSFER' && rule.toAccountId) {
        const t = await this.txService.transfer(workspaceId, rule.createdById, {
          fromAccountId: rule.accountId, toAccountId: rule.toAccountId,
          amount: amountStr, date: scheduledFor.toISOString(),
          idempotencyKey: `rec-${rule.id}-${scheduledFor.toISOString()}`,
        }) as { id: string };
        txnId = t.id;
      } else {
        const t = await this.txService.create(workspaceId, rule.createdById, {
          kind: rule.kind as 'EXPENSE' | 'INCOME', title: rule.title, amount: amountStr,
          accountId: rule.accountId, categoryId: rule.categoryId ?? undefined,
          occurredAt: scheduledFor.toISOString(), isRecurring: true,
          idempotencyKey: `rec-${rule.id}-${scheduledFor.toISOString()}`,
        }) as { id: string };
        txnId = t.id;
      }

      await this.prisma.recurringRun.update({ where: { id: runClaim.id }, data: { transactionId: txnId } });
      await this.prisma.notification.create({
        data: {
          userId, workspaceId, kind: 'recurring.posted',
          title: `Recurring posted: ${rule.title}`,
          body: `₹${amountStr} ${rule.kind.toLowerCase()} scheduled for ${scheduledFor.toDateString()}.`,
        },
      });

      const next = advance(rule.frequency, scheduledFor);
      await this.prisma.recurringRule.update({
        where: { id: rule.id },
        data: rule.endDate && next > rule.endDate ? { active: false } : { nextRunAt: next },
      });
      posted.push({ ruleId: rule.id, scheduledFor, transactionId: txnId });
    }
    return { postedCount: posted.length, posted };
  }
}

function advance(freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUALLY', from: Date): Date {
  const d = new Date(from);
  switch (freq) {
    case 'DAILY': d.setUTCDate(d.getUTCDate() + 1); return d;
    case 'WEEKLY': d.setUTCDate(d.getUTCDate() + 7); return d;
    case 'QUARTERLY': d.setUTCMonth(d.getUTCMonth() + 3); return d;
    case 'ANNUALLY': d.setUTCFullYear(d.getUTCFullYear() + 1); return d;
    default: d.setUTCMonth(d.getUTCMonth() + 1); return d;
  }
}
