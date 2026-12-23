import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, activeWorkspacePath } from '../api/client';

export type CreditSummary = {
  cycleStart: string; nextBillAt: string; nextDueAt: string;
  cycleSpendPaise: string; owedPaise: string; utilizationPct: number; minDuePaise: string;
} | null;

export type Account = {
  id: string; name: string; bankName: string | null; type: string; currency: string;
  openingBalance: string; currentBalance: string; color: string | null; icon: string | null;
  minBalance: string | null; status: 'ACTIVE' | 'ARCHIVED';
  creditLimit?: string | null; billDay?: number | null; dueDay?: number | null; credit?: CreditSummary;
};

export type Category = { id: string; name: string; type: 'EXPENSE' | 'INCOME'; icon: string | null; color: string | null };

export type Summary = {
  totalBalancePaise: string;
  monthIncomePaise: string;
  monthExpensePaise: string;
  monthSavingsPaise: string;
  lowBalanceAccounts: string[];
  byCategory: { categoryId: string | null; name: string; color: string; amountPaise: string }[];
  accounts: Account[];
  recent: Txn[];
};

export type Txn = {
  id: string; kind: 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'REVERSAL';
  title: string; amountPaise: string; occurredAt: string; paymentMethod: string | null;
  category: { name: string; color: string; icon: string | null } | null;
  legs: { accountId: string; direction: 'DEBIT' | 'CREDIT' }[];
  paidBy?: { name: string };
};

const KEY = ['paisalog'];

export const useSummary = () =>
  useQuery({
    queryKey: [...KEY, 'summary'],
    queryFn: async () => (await api.get<Summary>(activeWorkspacePath('/summary'))).data,
  });

export const useTransactions = (
  params: { search?: string; kind?: string; page?: number; categoryId?: string; accountId?: string } = {},
) =>
  useQuery({
    queryKey: [...KEY, 'transactions', params],
    queryFn: async () =>
      (await api.get<{ items: Txn[]; total: number }>(activeWorkspacePath('/transactions'), { params })).data,
  });

export const useAccounts = () =>
  useQuery({
    queryKey: [...KEY, 'accounts'],
    queryFn: async () => (await api.get<Account[]>(activeWorkspacePath('/accounts'))).data,
  });

export const useCategories = (type?: 'EXPENSE' | 'INCOME') =>
  useQuery({
    queryKey: [...KEY, 'categories', type],
    queryFn: async () =>
      (await api.get<Category[]>(activeWorkspacePath('/categories'), { params: type ? { type } : {} })).data,
  });

const useInvalidate = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: KEY });
};

/** All financial mutations carry a client-generated idempotency key (offline-safe replays). */
const idemKey = () => `mob-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export const useCreateTransaction = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (dto: Record<string, unknown>) =>
      (await api.post(activeWorkspacePath('/transactions'), { ...dto, idempotencyKey: idemKey() })).data,
    onSuccess: invalidate,
  });
};

export const useCreateTransfer = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (dto: Record<string, unknown>) =>
      (await api.post(activeWorkspacePath('/transfers'), { ...dto, idempotencyKey: idemKey() })).data,
    onSuccess: invalidate,
  });
};

export const useCreateAccount = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (dto: Record<string, unknown>) =>
      (await api.post(activeWorkspacePath('/accounts'), dto)).data,
    onSuccess: invalidate,
  });
};

export const useReverseTransaction = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => (await api.post(activeWorkspacePath(`/transactions/${id}/reverse`))).data,
    onSuccess: invalidate,
  });
};

// ---- Phase 2: members, invites, roles ----

export type Member = {
  id: string; status: 'ACTIVE' | 'INVITED' | 'DEACTIVATED';
  user: { id: string; email: string; name: string };
  role: { id: string; name: string };
};

export type Invitation = {
  id: string; email: string; role: string; token: string; expiresAt: string;
  workspace?: { id: string; name: string };
};

export const useMembers = (enabled = true) =>
  useQuery({
    queryKey: [...KEY, 'members'],
    enabled,
    retry: 0,
    queryFn: async () =>
      (await api.get<{ members: Member[]; invitations: Invitation[] }>(activeWorkspacePath('/members'))).data,
  });

export const useInviteMember = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (dto: { email: string; role?: string }) =>
      (await api.post(activeWorkspacePath('/members/invite'), dto)).data,
    onSuccess: invalidate,
  });
};

export const useMyInvitations = () =>
  useQuery({
    queryKey: [...KEY, 'my-invitations'],
    queryFn: async () => (await api.get<Invitation[]>('/invitations/mine')).data,
  });

export const useAcceptInvitation = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (token: string) => (await api.post('/invitations/accept', { token })).data,
    onSuccess: invalidate,
  });
};

// ---- Phase 3: budgets, recurring, goals, notifications ----

export type BudgetStatus = {
  id: string; name: string; period: string; categoryId: string | null;
  categoryName: string; color: string;
  amountPaise: string; spentPaise: string; remainingPaise: string;
  pct: number; dailyRecommendPaise: string; projectedPaise: string; thresholds: number[];
};

export type RecurringRule = {
  id: string; kind: string; title: string; amountPaise: string; frequency: string;
  nextRunAt: string; endDate: string | null; autoPost: boolean;
};

export type Goal = {
  id: string; name: string; targetPaise: string; deadline: string | null;
  savedPaise: string; pct: number;
};

export type AppNotification = {
  id: string; kind: string; title: string; body: string; deepLink: string | null;
  readAt: string | null; createdAt: string;
};

export const useBudgetStatus = (enabled = true) =>
  useQuery({
    queryKey: [...KEY, 'budgets'],
    enabled,
    queryFn: async () => (await api.get<BudgetStatus[]>(activeWorkspacePath('/budgets/status'))).data,
  });

export const useCreateBudget = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (dto: { name: string; amount: string; categoryId?: string; period?: string; thresholdPcts?: number[] }) =>
      (await api.post(activeWorkspacePath('/budgets'), dto)).data,
    onSuccess: invalidate,
  });
};

export const useRecurringRules = (enabled = true) =>
  useQuery({
    queryKey: [...KEY, 'recurring'],
    enabled,
    queryFn: async () => (await api.get<RecurringRule[]>(activeWorkspacePath('/recurring'))).data,
  });

export const useRunDueRecurring = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async () => (await api.post<{ postedCount: number }>(activeWorkspacePath('/recurring/run'))).data,
    onSuccess: invalidate,
  });
};

export const useGoals = (enabled = true) =>
  useQuery({
    queryKey: [...KEY, 'goals'],
    enabled,
    queryFn: async () => (await api.get<Goal[]>(activeWorkspacePath('/goals'))).data,
  });

export const useCreateGoal = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (dto: { name: string; target: string; deadline?: string }) =>
      (await api.post(activeWorkspacePath('/goals'), dto)).data,
    onSuccess: invalidate,
  });
};

export const useContributeGoal = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, amount, note }: { id: string; amount: string; note?: string }) =>
      (await api.post(activeWorkspacePath(`/goals/${id}/contribute`), { amount, note })).data,
    onSuccess: invalidate,
  });
};

export const useNotifications = () =>
  useQuery({
    queryKey: [...KEY, 'notifications'],
    refetchInterval: 60_000,
    queryFn: async () => (await api.get<AppNotification[]>('/notifications')).data,
  });

export const useMarkNotificationRead = () => {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => (await api.patch(`/notifications/${id}/read`)).data,
    onSuccess: invalidate,
  });
};

// ---- Phase 4: reports & export ----

export type SeriesPoint = { month: string; incomePaise: string; expensePaise: string; netPaise: string };

export type CategoryTotal = {
  categoryId: string | null; name: string; color: string; amountPaise: string; pct: number;
};

export const useReportSeries = (months: number) =>
  useQuery({
    queryKey: [...KEY, 'series', months],
    queryFn: async () =>
      (await api.get<SeriesPoint[]>(activeWorkspacePath('/reports/series'), { params: { months } })).data,
  });

export const useReportByCategory = (range: { from?: string; to?: string; kind?: 'EXPENSE' | 'INCOME' }) =>
  useQuery({
    queryKey: [...KEY, 'by-category', range],
    queryFn: async () =>
      (await api.get<CategoryTotal[]>(activeWorkspacePath('/reports/by-category'), { params: range })).data,
  });

export const useExportCsv = () =>
  useMutation({
    mutationFn: async (params: Record<string, string | undefined>) =>
      (await api.get<string>(activeWorkspacePath('/export/transactions.csv'), { params, responseType: 'text' })).data,
  });

// ---- Phase 5: quick natural-language entry ----

export type ParseProposal = {
  kind: 'EXPENSE' | 'INCOME' | 'TRANSFER';
  title: string;
  amountPaise: string | null;
  occurredAt: string;
  categoryId: string | null;
  categoryName: string | null;
  paymentMethod: string | null;
  confidence: number;
  needs: { amount?: boolean; category?: boolean; accounts?: boolean };
  original: string;
};

export const useQuickParse = () =>
  useMutation({
    mutationFn: async (text: string) =>
      (await api.post<ParseProposal>(activeWorkspacePath('/ai/parse'), { text })).data,
  });
