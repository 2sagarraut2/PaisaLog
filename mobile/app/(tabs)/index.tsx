import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Card, Section, MoneyText, ProgressBar, EmptyState } from '../../src/components/ui';
import { useTheme, formatMoney } from '../../src/theme/tokens';
import { useSummary, useNotifications } from '../../src/hooks/queries';
import { useAuth } from '../../src/store/auth';

export default function Dashboard() {
  const t = useTheme();
  const router = useRouter();
  const { data, isPending, isError, refetch } = useSummary();
  const { data: notes } = useNotifications();
  const user = useAuth((s) => s.user);
  const unreadCount = (notes ?? []).filter((n) => !n.readAt).length;
  const totalExpense = data ? BigInt(data.monthExpensePaise) : 0n;

  return (
    <Screen scroll>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: t.onPrimary, fontWeight: '800' }}>{(user?.name ?? '?').slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={{ marginLeft: 12, flex: 1 }}>
          <Text style={{ fontSize: 13, color: t.muted }}>Welcome back</Text>
          <Text style={{ fontSize: 17, fontWeight: '700', color: t.text }}>{user?.name ?? '—'}</Text>
        </View>
        <Pressable
          onPress={() => router.push('/notifications')}
          hitSlop={8}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.card, borderWidth: 1, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 19 }}>🔔</Text>
          {unreadCount > 0 && (
            <View style={{ position: 'absolute', top: -3, right: -3, minWidth: 19, height: 19, borderRadius: 10, backgroundColor: t.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
              <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '800' }}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
            </View>
          )}
        </Pressable>
      </View>

      {/* Hero */}
      <View style={{ backgroundColor: t.heroFrom, borderRadius: 22, padding: 22, marginBottom: 16 }}>
        <Text style={{ color: '#BBB', fontSize: 13 }}>Total balance · {data?.accounts.length ?? 0} accounts · INR</Text>
        <Text style={{ color: '#FFF', fontSize: 36, fontWeight: '700', marginVertical: 4, fontVariant: ['tabular-nums'] }}>
          {data ? formatMoney(data.totalBalancePaise) : '…'}
        </Text>
        <Text style={{ color: '#D4D4D4', fontSize: 12.5 }}>
          {data ? `${BigInt(data.monthSavingsPaise) >= 0n ? '▲' : '▼'} ${formatMoney(data.monthSavingsPaise)} this month` : ''}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
          <HeroStat label="↗ Income" value={data?.monthIncomePaise} color="#6EE7B7" />
          <HeroStat label="↘ Expenses" value={data?.monthExpensePaise} color="#FCA5A5" />
        </View>
      </View>

      {isError && (
        <Card>
          <Text style={{ color: t.text, marginBottom: 10 }}>Can’t reach the server. Check EXPO_PUBLIC_API_URL.</Text>
          <Pressable onPress={() => refetch()}><Text style={{ color: t.accentText, fontWeight: '600' }}>Retry</Text></Pressable>
        </Card>
      )}

      <Section title="Accounts" action="Add account" onAction={() => router.push('/add-account')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
        {(data?.accounts ?? []).map((a) => {
          const low = data?.lowBalanceAccounts.includes(a.id);
          return (
            <View key={a.id} style={{ backgroundColor: t.card, borderRadius: 16, borderWidth: 1, borderColor: t.line, padding: 14, marginRight: 12, minWidth: 170 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: a.color ?? t.chip, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 12 }}>{a.name.slice(0, 1)}</Text>
                </View>
                <Text style={{ fontWeight: '600', color: t.text, fontSize: 13 }}>{a.name}</Text>
              </View>
              <Text style={{ fontSize: 19, fontWeight: '700', marginTop: 10, color: low ? t.danger : t.text, fontVariant: ['tabular-nums'] }}>
                {a.type === 'CREDIT_CARD' && a.credit
                  ? formatMoney(a.credit.owedPaise)
                  : formatMoney(a.currentBalance)}
              </Text>
              {a.type === 'CREDIT_CARD' && a.credit ? (
                <Text style={{ fontSize: 11.5, color: a.credit.utilizationPct >= 80 ? t.danger : t.muted, marginTop: 2 }}>
                  owes · {a.credit.utilizationPct}% used · due {new Date(a.credit.nextDueAt).toLocaleDateString()}
                </Text>
              ) : (
                low && <Text style={{ fontSize: 11.5, color: t.warning, marginTop: 2 }}>⚠ Below minimum balance</Text>
              )}
            </View>
          );
        })}
        <Pressable onPress={() => router.push('/quick-entry')} style={{ minWidth: 130, borderRadius: 16, borderWidth: 1, borderColor: t.line, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
          <Text style={{ color: t.text, fontWeight: '700' }}>✨ Quick add</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/add-account')} style={{ minWidth: 130, borderRadius: 16, borderWidth: 1, borderColor: t.line, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
          <Text style={{ color: t.muted, fontWeight: '600' }}>＋ Add account</Text>
        </Pressable>
        {isPending && <Text style={{ color: t.muted }}>Loading accounts…</Text>}
      </ScrollView>

      <Pressable onPress={() => router.push('/finance')}>
        <Card style={{ marginBottom: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Text style={{ fontWeight: '700', color: t.text, fontSize: 14 }}>Budgets &amp; goals</Text>
            <Text style={{ fontSize: 12, color: t.muted, marginTop: 2 }}>Threshold alerts, savings goals, recurring</Text>
          </View>
          <Text style={{ color: t.muted, fontSize: 18 }}>›</Text>
        </Card>
      </Pressable>

      <Section title="Recent activity" action="See all" onAction={() => router.push('/transactions')} />

      <Card>
        {!data || data.recent.length === 0 ? (
          <EmptyState title="No transactions yet" hint="Tap ＋ to record your first entry" />
        ) : (
          data.recent.slice(0, 6).map((x) => {
            const item = x as unknown as { id: string; kind: string; title: string; amountPaise: string; occurredAt: string; category?: { name: string } | null };
            const signed = item.kind === 'INCOME' ? 'INCOME' as const : item.kind === 'EXPENSE' ? 'EXPENSE' as const : null;
            return (
              <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: t.line }}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text style={{ fontWeight: '600', color: t.text, fontSize: 14 }} numberOfLines={1}>
                    {item.title}{item.kind === 'TRANSFER' ? '  ·TRANSFER' : ''}
                  </Text>
                  <Text style={{ fontSize: 12, color: t.muted, marginTop: 1 }}>
                    {item.category?.name ?? (item.kind === 'TRANSFER' ? 'Between accounts' : '—')} · {new Date(item.occurredAt).toLocaleDateString()}
                  </Text>
                </View>
                <MoneyText paise={item.amountPaise} size={14} signed={signed} color={signed === 'INCOME' ? t.income : undefined} />
              </View>
            );
          })
        )}
      </Card>

      <Section title="Spending by category" action="Reports" onAction={() => router.push('/reports')} />
      <Card>
        {!data || data.byCategory.length === 0 ? (
          <EmptyState title="No expenses this month yet" hint="Tap ＋ to add your first one" />
        ) : (
          data.byCategory.slice(0, 6).map((c) => {
            const amt = BigInt(c.amountPaise);
            const pct = totalExpense > 0n ? Number((amt * 100n) / totalExpense) : 0;
            return (
              <View key={c.categoryId ?? c.name} style={{ marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={{ fontSize: 13.5, fontWeight: '600', color: t.text }}>{c.name}</Text>
                  <Text style={{ fontSize: 13, color: t.muted, fontVariant: ['tabular-nums'] }}>{formatMoney(c.amountPaise)} · {pct}%</Text>
                </View>
                <ProgressBar pct={pct} neutral />
              </View>
            );
          })
        )}
      </Card>
    </Screen>
  );
}

function HeroStat({ label, value, color }: { label: string; value?: string; color: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 14, padding: 12 }}>
      <Text style={{ fontSize: 11, color: '#BBB' }}>{label}</Text>
      <Text style={{ fontWeight: '700', fontSize: 15.5, color, marginTop: 3, fontVariant: ['tabular-nums'] }}>
        {value ? formatMoney(value) : '…'}
      </Text>
    </View>
  );
}
