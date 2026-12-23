import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { toPaise, serializeMoney } from '../../common/money';
import { InjectPrisma } from '../../common/decorators';
import { Prisma as Db } from '@prisma/client';
import type { Prisma, PrismaClient } from '../../common/prisma.module';

export interface CreateTransactionDto {
  kind: 'EXPENSE' | 'INCOME';
  title: string;
  amount: string; // decimal string, e.g. "2500.00"
  accountId: string;
  categoryId?: string;
  occurredAt?: string; // ISO date
  paymentMethod?: string;
  description?: string;
  notes?: string;
  tags?: string[];
  isRecurring?: boolean;
  idempotencyKey?: string;
  /** Split across categories; must sum exactly to amount. */
  splits?: { categoryId: string; amount: string }[];
}

export interface CreateTransferDto {
  fromAccountId: string;
  toAccountId: string;
  amount: string;
  date?: string;
  reference?: string;
  note?: string;
  idempotencyKey?: string;
}

type Tx = Db.TransactionClient;

@Injectable()
export class TransactionsService {
  constructor(@InjectPrisma() private readonly prisma: Prisma) {}

  /**
   * Expense = 1 DEBIT leg, Income = 1 CREDIT leg.
   * Insert tx + legs + balance update + audit — all in ONE database transaction.
   * Idempotent per (workspace, idempotencyKey): replays return the original tx.
   */
  async create(workspaceId: string, userId: string, dto: CreateTransactionDto) {
    const amount = toPaise(dto.amount);
    if (amount <= 0n) throw new BadRequestException('Amount must be positive');

    if (dto.splits?.length) {
      const splitTotal = dto.splits.reduce((s, x) => s + toPaise(x.amount), 0n);
      if (splitTotal !== amount) {
        throw new BadRequestException('Split amounts must sum exactly to the transaction amount');
      }
    }

    const account = await this.prisma.account.findFirst({
      where: { id: dto.accountId, workspaceId, deletedAt: null, status: 'ACTIVE' },
    });
    if (!account) throw new NotFoundException('Account not found in this workspace');
    if (dto.categoryId) {
      const cat = await this.prisma.category.findFirst({
        where: { id: dto.categoryId, workspaceId, deletedAt: null },
      });
      if (!cat) throw new NotFoundException('Category not found in this workspace');
    }

    if (dto.idempotencyKey) {
      const existing = await this.prisma.transaction.findUnique({
        where: { workspaceId_idempotencyKey: { workspaceId, idempotencyKey: dto.idempotencyKey } },
      });
      if (existing) return serializeMoney(existing); // replay guard (offline queue)
    }

    const created = await this.prisma.$transaction(async (tx: Tx) => {
      const txn = await tx.transaction.create({
        data: {
          workspaceId,
          kind: dto.kind,
          title: dto.title,
          amountPaise: amount,
          currency: account.currency,
          categoryId: dto.categoryId,
          paidByUserId: userId,
          createdById: userId,
          occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : new Date(),
          paymentMethod: dto.paymentMethod,
          description: dto.description,
          notes: dto.notes,
          tags: dto.tags ?? [],
          isRecurring: dto.isRecurring ?? false,
          idempotencyKey: dto.idempotencyKey,
          legs: {
            create: [{
              accountId: account.id,
              direction: dto.kind === 'INCOME' ? 'CREDIT' : 'DEBIT',
              amountPaise: amount,
            }],
          },
          splits: dto.splits
            ? { create: dto.splits.map((s) => ({ categoryId: s.categoryId, amountPaise: toPaise(s.amount) })) }
            : undefined,
        },
        include: { legs: true, splits: true },
      });

      // Balance projection: DEBIT reduces, CREDIT increases.
      const delta = dto.kind === 'INCOME' ? amount : -amount;
      await tx.account.update({
        where: { id: account.id },
        data: { currentBalance: { increment: delta } },
      });

      await tx.auditLog.create({
        data: { workspaceId, userId, entity: 'Transaction', entityId: txn.id, action: 'CREATE' },
      });
      return txn;
    });

    return serializeMoney(created);
  }

  /**
   * Transfer = single TRANSFER transaction with DEBIT + CREDIT legs.
   * Both account updates happen in the same $transaction: never partially applied.
   * Excluded from income/expense aggregates by kind=TRANSFER.
   */
  async transfer(workspaceId: string, userId: string, dto: CreateTransferDto) {
    const amount = toPaise(dto.amount);
    if (amount <= 0n) throw new BadRequestException('Amount must be positive');
    if (dto.fromAccountId === dto.toAccountId) {
      throw new BadRequestException('Source and destination accounts must differ');
    }

    const [from, to] = await Promise.all([
      this.prisma.account.findFirst({ where: { id: dto.fromAccountId, workspaceId, deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.account.findFirst({ where: { id: dto.toAccountId, workspaceId, deletedAt: null, status: 'ACTIVE' } }),
    ]);
    if (!from) throw new NotFoundException('Source account not found');
    if (!to) throw new NotFoundException('Destination account not found');
    if (from.currency !== to.currency) {
      // Phase 5 (multi-currency): FX-rate leg. Refuse rather than guess.
      throw new BadRequestException('Cross-currency transfers are not enabled yet');
    }

    if (dto.idempotencyKey) {
      const existing = await this.prisma.transaction.findUnique({
        where: { workspaceId_idempotencyKey: { workspaceId, idempotencyKey: dto.idempotencyKey } },
      });
      if (existing) return serializeMoney(existing);
    }

    const created = await this.prisma.$transaction(async (tx: Tx) => {
      const txn = await tx.transaction.create({
        data: {
          workspaceId,
          kind: 'TRANSFER',
          title: `Transfer ${from.name} → ${to.name}`,
          amountPaise: amount,
          currency: from.currency,
          paidByUserId: userId,
          createdById: userId,
          occurredAt: dto.date ? new Date(dto.date) : new Date(),
          idempotencyKey: dto.idempotencyKey,
          legs: {
            create: [
              { accountId: from.id, direction: 'DEBIT', amountPaise: amount },
              { accountId: to.id, direction: 'CREDIT', amountPaise: amount },
            ],
          },
          transfer: {
            create: { fromAccountId: from.id, toAccountId: to.id, reference: dto.reference, note: dto.note },
          },
        },
        include: { legs: true, transfer: true },
      });

      await tx.account.update({ where: { id: from.id }, data: { currentBalance: { decrement: amount } } });
      await tx.account.update({ where: { id: to.id }, data: { currentBalance: { increment: amount } } });

      await tx.auditLog.create({
        data: {
          workspaceId, userId, entity: 'Transfer', entityId: txn.id, action: 'CREATE',
          diff: { from: from.id, to: to.id, amountPaise: amount.toString() },
        },
      });
      return txn;
    });

    return serializeMoney(created);
  }

  /**
   * "Delete" = post a REVERSAL transaction (opposite balance effect) and mark the
   * original REVERSED. Original rows and their audit history are never removed.
   */
  async reverse(workspaceId: string, userId: string, transactionId: string) {
    const original = await this.prisma.transaction.findFirst({
      where: { id: transactionId, workspaceId, deletedAt: null },
      include: { legs: true },
    });
    if (!original) throw new NotFoundException('Transaction not found');
    if (original.status === 'REVERSED') throw new BadRequestException('Already reversed');
    if (original.kind === 'REVERSAL') throw new BadRequestException('Cannot reverse a reversal');

    const reversed = await this.prisma.$transaction(async (tx: Tx) => {
      const txn = await tx.transaction.create({
        data: {
          workspaceId,
          kind: 'REVERSAL',
          status: 'POSTED',
          title: `Reversal: ${original.title}`,
          amountPaise: original.amountPaise,
          currency: original.currency,
          paidByUserId: userId,
          createdById: userId,
          occurredAt: new Date(),
          reversalOfId: original.id,
          legs: {
            create: original.legs.map((leg) => ({
              accountId: leg.accountId,
              direction: leg.direction === 'DEBIT' ? 'CREDIT' : 'DEBIT',
              amountPaise: leg.amountPaise,
            })),
          },
        },
      });

      for (const leg of original.legs) {
        const delta = leg.direction === 'DEBIT' ? leg.amountPaise : -leg.amountPaise;
        await tx.account.update({
          where: { id: leg.accountId },
          data: { currentBalance: { increment: delta } },
        });
      }

      await tx.transaction.update({ where: { id: original.id }, data: { status: 'REVERSED', deletedAt: new Date() } });
      await tx.auditLog.create({
        data: {
          workspaceId, userId, entity: 'Transaction', entityId: original.id,
          action: 'REVERSE', diff: { reversalId: txn.id },
        },
      });
      return txn;
    });

    return serializeMoney(reversed);
  }

  /** Paginated list with filters. Transfers/REVERSALs can be included or excluded. */
  async list(
    workspaceId: string,
    q: {
      from?: string; to?: string; kind?: string; accountId?: string; categoryId?: string;
      search?: string; page?: number; pageSize?: number;
    },
  ) {
    const page = Math.max(1, Number(q.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(q.pageSize) || 30));
    const where: Db.TransactionWhereInput = { workspaceId, deletedAt: null };
    if (q.kind && ['EXPENSE', 'INCOME', 'TRANSFER', 'REVERSAL'].includes(q.kind)) {
      where.kind = q.kind as Db.TransactionWhereInput['kind'];
    }
    if (q.accountId) where.legs = { some: { accountId: q.accountId } };
    if (q.categoryId) where.categoryId = q.categoryId;
    if (q.from || q.to) {
      where.occurredAt = {
        ...(q.from ? { gte: new Date(q.from) } : {}),
        ...(q.to ? { lte: new Date(q.to) } : {}),
      };
    }
    if (q.search) {
      where.OR = [
        { title: { contains: q.search, mode: 'insensitive' } },
        { description: { contains: q.search, mode: 'insensitive' } },
        { tags: { has: q.search.replace(/^#/, '') } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { legs: true, category: true, paidBy: { select: { id: true, name: true } } },
      }),
      this.prisma.transaction.count({ where }),
    ]);

    return serializeMoney({ items, total, page, pageSize });
  }
}
