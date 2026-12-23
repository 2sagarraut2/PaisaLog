import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { toPaise, serializeMoney } from '../../common/money';
import { InjectPrisma } from '../../common/decorators';
import type { Prisma } from '../../common/prisma.module';

export interface UpsertAccountDto {
  name: string;
  bankName?: string;
  type?: 'SAVINGS' | 'CURRENT' | 'CASH' | 'CREDIT_CARD' | 'WALLET' | 'FIXED_DEPOSIT' | 'OTHER';
  currency?: string;
  openingBalance?: string; // decimal string
  color?: string;
  icon?: string;
  minBalance?: string;
  creditLimit?: string; // paise decimal string, CREDIT_CARD
  billDay?: number; // 1..28
  dueDay?: number; // 1..28
  notes?: string;
}

@Injectable()
export class AccountsService {
  constructor(@InjectPrisma() private readonly prisma: Prisma) {}

  async create(workspaceId: string, userId: string, dto: UpsertAccountDto) {
    const opening = dto.openingBalance ? toPaise(dto.openingBalance) : 0n;
    if (opening < 0n) throw new BadRequestException('Opening balance cannot be negative');
    const type = dto.type ?? 'SAVINGS';
    this.validateCreditFields(type, dto);
    const account = await this.prisma.account.create({
      data: {
        workspaceId,
        name: dto.name,
        bankName: dto.bankName,
        type,
        currency: (dto.currency ?? 'INR').toUpperCase(),
        openingBalance: opening,
        currentBalance: opening, // opening balance seeds the projection
        color: dto.color,
        icon: dto.icon,
        minBalance: dto.minBalance ? toPaise(dto.minBalance) : null,
        creditLimit: dto.creditLimit ? toPaise(dto.creditLimit) : null,
        billDay: dto.billDay ?? null,
        dueDay: dto.dueDay ?? null,
        notes: dto.notes,
        createdById: userId,
      },
    });
    await this.prisma.auditLog.create({
      data: { workspaceId, userId, entity: 'Account', entityId: account.id, action: 'CREATE' },
    });
    return serializeMoney(account);
  }

  async list(workspaceId: string, includeArchived = false) {
    const accounts = await this.prisma.account.findMany({
      where: { workspaceId, deletedAt: null, ...(includeArchived ? {} : { status: 'ACTIVE' }) },
      orderBy: { createdAt: 'asc' },
    });
    const enriched = [];
    for (const a of accounts) {
      const credit = a.type === 'CREDIT_CARD' ? await creditSummaryFor(this.prisma, workspaceId, a) : null;
      enriched.push({ ...a, credit });
    }
    return serializeMoney(enriched);
  }

  async update(workspaceId: string, userId: string, id: string, dto: Partial<UpsertAccountDto>) {
    const account = await this.prisma.account.findFirst({ where: { id, workspaceId, deletedAt: null } });
    if (!account) throw new NotFoundException('Account not found');
    if (dto.openingBalance !== undefined) {
      throw new BadRequestException('Opening balance is immutable once set; post a correcting transaction instead');
    }
    const updated = await this.prisma.account.update({
      where: { id },
      data: {
        name: dto.name,
        bankName: dto.bankName,
        type: dto.type,
        color: dto.color,
        icon: dto.icon,
        notes: dto.notes,
        ...(dto.minBalance !== undefined ? { minBalance: toPaise(dto.minBalance) } : {}),
        ...(dto.creditLimit !== undefined ? { creditLimit: toPaise(dto.creditLimit) } : {}),
        ...(dto.billDay !== undefined ? { billDay: dto.billDay } : {}),
        ...(dto.dueDay !== undefined ? { dueDay: dto.dueDay } : {}),
      },
    });
    await this.prisma.auditLog.create({
      data: { workspaceId, userId, entity: 'Account', entityId: id, action: 'UPDATE' },
    });
    return serializeMoney(updated);
  }

  /** Archive (soft hide). Deleting an account with history is refused. */
  async archive(workspaceId: string, userId: string, id: string) {
    const account = await this.prisma.account.findFirst({ where: { id, workspaceId, deletedAt: null } });
    if (!account) throw new NotFoundException('Account not found');
    const used = await this.prisma.transactionLeg.count({ where: { accountId: id } });
    if (used > 0 && account.currentBalance !== 0n) {
      throw new BadRequestException('Move the remaining balance out before archiving');
    }
    const updated = await this.prisma.account.update({ where: { id }, data: { status: 'ARCHIVED' } });
    await this.prisma.auditLog.create({
      data: { workspaceId, userId, entity: 'Account', entityId: id, action: 'DELETE(SOFT)' },
    });
    return serializeMoney(updated);
  }

  private validateCreditFields(type: string, dto: UpsertAccountDto) {
    for (const day of [dto.billDay, dto.dueDay]) {
      if (day !== undefined && (day < 1 || day > 28)) {
        throw new BadRequestException('billDay/dueDay must be between 1 and 28');
      }
    }
    if (type === 'CREDIT_CARD' && dto.creditLimit) {
      if (toPaise(dto.creditLimit) <= 0n) throw new BadRequestException('Credit limit must be positive');
    }
  }

}

/**
 * Statement math for credit cards. Charges DEBITED to this account since the
 * current cycle start (billDay) are the pending statement; amount owed is the
 * negative projected balance; utilisation is owed/limit — all integer paise.
 */
export async function creditSummaryFor(
  prisma: Prisma,
  workspaceId: string,
  a: { id: string; currentBalance: bigint; creditLimit: bigint | null; billDay: number | null; dueDay: number | null },
) {
  const now = new Date();
  const billDay = a.billDay ?? 1;
  const dueDay = a.dueDay ?? ((billDay + 15) % 28) + 1;

  // Current cycle: started on the most recent billDay; next bill on the next one.
  const dayOfMonth = now.getUTCDate();
  const cycleStart = dayOfMonth >= billDay
    ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), billDay))
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, billDay));
  const nextBill = dayOfMonth >= billDay
    ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, billDay))
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), billDay));
  const nextDue = dueDay > billDay
    ? new Date(Date.UTC(nextBill.getUTCFullYear(), nextBill.getUTCMonth(), dueDay))
    : new Date(Date.UTC(nextBill.getUTCFullYear(), nextBill.getUTCMonth() + 1, dueDay));

  const agg = await prisma.transactionLeg.aggregate({
    _sum: { amountPaise: true },
    where: {
      accountId: a.id,
      direction: 'DEBIT',
      transaction: { workspaceId, deletedAt: null, status: 'POSTED', kind: 'EXPENSE', occurredAt: { gte: cycleStart } },
    },
  });
  const cycleSpend = agg._sum.amountPaise ?? 0n;
  const owed = a.currentBalance < 0n ? -a.currentBalance : 0n;
  const limit = a.creditLimit ?? 0n;
  const utilizationPct = limit > 0n ? Number((owed * 100n) / limit) : 0;
  const minDuePaise = owed > 0n ? (owed * 5n + 99n) / 100n : 0n; // 5%, rounded up

  return { cycleStart: cycleStart.toISOString(), nextBillAt: nextBill.toISOString(), nextDueAt: nextDue.toISOString(), cycleSpendPaise: cycleSpend, owedPaise: owed, utilizationPct, minDuePaise };
}
