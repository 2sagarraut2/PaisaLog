/**
 * Dev seed: creates a demo workspace with accounts and transactions so the app
 * has realistic data on first run. Demo data is flagged via the "Demo" tag —
 * real records never carry it.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { MEMBER_DEFAULT_PERMISSIONS } from '../src/common/permissions';
import { DEFAULT_CATEGORIES } from '../src/modules/auth/default-categories';

const prisma = new PrismaClient();
const C = (rupees: string | number) => BigInt(rupees) * 100n; // rupees -> paise

async function main() {
  const email = 'demo@paisalog.app';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log('Seed already applied.');
    return;
  }

  const passwordHash = await bcrypt.hash('Demo@1234', 12);
  const user = await prisma.user.create({ data: { email, passwordHash, name: 'Demo User' } });
  const ws = await prisma.workspace.create({ data: { name: 'Demo Workspace', ownerId: user.id } });

  const admin = await prisma.role.create({
    data: { workspaceId: ws.id, name: 'Admin', isSystem: true, permissions: { create: [{ permission: '*' }] } },
  });
  await prisma.role.create({
    data: {
      workspaceId: ws.id,
      name: 'Member',
      isSystem: true,
      permissions: { create: MEMBER_DEFAULT_PERMISSIONS.map((p) => ({ permission: p })) },
    },
  });
  await prisma.workspaceMember.create({
    data: { workspaceId: ws.id, userId: user.id, roleId: admin.id },
  });
  await prisma.category.createMany({ data: DEFAULT_CATEGORIES.map((c) => ({ ...c, workspaceId: ws.id })) });

  const cat = (name: string) => prisma.category.findFirst({ where: { workspaceId: ws.id, name, type: 'EXPENSE' } });
  const salaryCat = await prisma.category.findFirst({ where: { workspaceId: ws.id, name: 'Salary', type: 'INCOME' } });
  const groceries = await cat('Groceries');
  const electricity = await cat('Electricity');
  const emi = await cat('EMI');
  const dining = await cat('Dining');
  const fuel = await cat('Fuel');

  const mkAccount = (name: string, bank: string, type: string, balance: string, color: string, min?: string) =>
    prisma.account.create({
      data: {
        workspaceId: ws.id, name, bankName: bank, type: type as never, openingBalance: C(balance),
        currentBalance: C(balance), color, createdById: user.id,
        minBalance: min ? C(min) : null,
      },
    });

  const hdfc = await mkAccount('HDFC Savings', 'HDFC Bank', 'SAVINGS', '85000', '#0052B8');
  const sbi = await mkAccount('SBI Savings', 'SBI', 'SAVINGS', '45000', '#2E77D0');
  const icici = await mkAccount('ICICI Savings', 'ICICI Bank', 'SAVINGS', '30000', '#64748B');
  const cash = await mkAccount('Cash Wallet', null as never, 'CASH', '5000', '#059669', '10000');

  const now = new Date();
  const d = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86400_000);

  const post = async (
    kind: 'EXPENSE' | 'INCOME', account: { id: string }, title: string, amount: bigint,
    categoryId: string | null, daysAgo: number, method: string,
  ) => {
    await prisma.transaction.create({
      data: {
        workspaceId: ws.id, kind, title, amountPaise: amount, currency: 'INR',
        categoryId, paidByUserId: user.id, createdById: user.id, occurredAt: d(daysAgo),
        paymentMethod: method, tags: ['Demo'],
        legs: { create: [{ accountId: account.id, direction: kind === 'INCOME' ? 'CREDIT' : 'DEBIT', amountPaise: amount }] },
      },
    });
    await prisma.account.update({
      where: { id: account.id },
      data: { currentBalance: { increment: kind === 'INCOME' ? amount : -amount } },
    });
  };

  await post('INCOME', hdfc, 'Monthly salary', C(75000), salaryCat?.id ?? null, 21, 'NEFT');
  await post('EXPENSE', sbi, 'Home loan EMI', C(12000), emi?.id ?? null, 21, 'AutoDebit');
  await post('EXPENSE', hdfc, 'Electricity bill', C(1500), electricity?.id ?? null, 1, 'AutoPay');
  await post('EXPENSE', hdfc, 'Weekly groceries — BigBasket', C(2500), groceries?.id ?? null, 0, 'UPI');
  await post('EXPENSE', icici, 'Dinner with family', C(1240), dining?.id ?? null, 1, 'Card');
  await post('EXPENSE', cash, 'Petrol — Indian Oil', C(2000), fuel?.id ?? null, 0, 'Cash');

  // A transfer: one record, two legs, excluded from income/expense totals.
  const transferAmt = C(10000);
  await prisma.transaction.create({
    data: {
      workspaceId: ws.id, kind: 'TRANSFER', title: 'Transfer HDFC Savings → SBI Savings',
      amountPaise: transferAmt, currency: 'INR', paidByUserId: user.id, createdById: user.id,
      occurredAt: d(0), tags: ['Demo'],
      legs: {
        create: [
          { accountId: hdfc.id, direction: 'DEBIT', amountPaise: transferAmt },
          { accountId: sbi.id, direction: 'CREDIT', amountPaise: transferAmt },
        ],
      },
      transfer: { create: { fromAccountId: hdfc.id, toAccountId: sbi.id, reference: 'UTR-DEMO-388271' } },
    },
  });
  await prisma.account.update({ where: { id: hdfc.id }, data: { currentBalance: { decrement: transferAmt } } });
  await prisma.account.update({ where: { id: sbi.id }, data: { currentBalance: { increment: transferAmt } } });

  console.log('Seed done. Login: demo@paisalog.app / Demo@1234');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
