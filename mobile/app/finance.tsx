import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Screen, Card, Section, Field, Button, Chip, ProgressBar, ErrorNote, EmptyState, MoneyText } from '../src/components/ui';
import { useTheme, formatMoney } from '../src/theme/tokens';
import { toPaise } from '../src/api/money';
import {
  useBudgetStatus, useCreateBudget, useGoals, useCreateGoal, useContributeGoal,
  useRecurringRules, useRunDueRecurring, useCategories,
} from '../src/hooks/queries';

function BudgetsSection() {
  const t = useTheme();
  const { data: budgets } = useBudgetStatus();
  const { data: cats } = useCategories('EXPENSE');
  const create = useCreateBudget();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>();

  const valid = !!name.trim() && toPaise(amount) !== null;
  const submit = () => {
    if (!valid) return;
    create.mutate(
      { name: name.trim(), amount, categoryId },
      { onSuccess: () => { setAdding(false); setName(''); setAmount(''); setCategoryId(undefined); } },
    );
  };

  return (
    <>
      <Section title="Budgets" action={adding ? 'Close' : 'New'} onAction={() => setAdding((v) => !v)} />
      {adding && (
        <Card>
          <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Food" compact />
          <Field label="Monthly limit (INR)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="5000" compact />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            <Chip label="All expenses" active={!categoryId} onPress={() => setCategoryId(undefined)} />
            {(cats ?? []).slice(0, 6).map((c) => (
              <Chip key={c.id} label={c.name} active={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
            ))}
          </View>
          <ErrorNote error={create.error} />
          <Button title="Create budget" onPress={submit} loading={create.isPending} />
        </Card>
      )}
      <Card>
        {!budgets?.length ? (
          <EmptyState title="No budgets yet" hint="Set one to get alerts at 50 / 75 / 90 / 100%" />
        ) : (
          budgets.map((b) => {
            const over = b.pct >= 100;
            const warn = b.pct >= 90;
            const overAmt = b.remainingPaise.startsWith('-') ? b.remainingPaise.slice(1) : b.remainingPaise;
            return (
              <View key={b.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.line }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={{ fontWeight: '700', color: t.text }}>{b.name}
                    <Text style={{ color: t.muted, fontWeight: '400', fontSize: 12 }}>  · {b.categoryName}</Text>
                  </Text>
                  <Text style={{ color: over ? t.danger : warn ? t.warning : t.muted, fontWeight: '700', fontSize: 12 }}>
                    {b.pct}%{over ? ' ⚠' : ''}
                  </Text>
                </View>
                <ProgressBar pct={Math.min(b.pct, 100)} danger={over || warn} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <MoneyText paise={b.spentPaise} size={13} />
                  <Text style={{ color: t.muted, fontSize: 12 }}>of {formatMoney(b.amountPaise)}</Text>
                </View>
                <Text style={{ color: over ? t.danger : t.muted, fontSize: 12, marginTop: 4 }}>
                  {over
                    ? `Over budget by ${formatMoney(overAmt)}`
                    : `${formatMoney(b.remainingPaise)} left · safe to spend ${formatMoney(b.dailyRecommendPaise)}/day`}
                </Text>
              </View>
            );
          })
        )}
      </Card>
    </>
  );
}

function GoalsSection() {
  const t = useTheme();
  const { data: goals } = useGoals();
  const createGoal = useCreateGoal();
  const contribute = useContributeGoal();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});

  const submit = () => {
    if (!name.trim() || toPaise(target) === null) return;
    createGoal.mutate(
      { name: name.trim(), target },
      { onSuccess: () => { setAdding(false); setName(''); setTarget(''); } },
    );
  };

  return (
    <>
      <Section title="Savings goals" action={adding ? 'Close' : 'New'} onAction={() => setAdding((v) => !v)} />
      {adding && (
        <Card>
          <Field label="Goal name" value={name} onChangeText={setName} placeholder="e.g. Emergency fund" compact />
          <Field label="Target (INR)" value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder="200000" compact />
          <ErrorNote error={createGoal.error} />
          <Button title="Create goal" onPress={submit} loading={createGoal.isPending} />
        </Card>
      )}
      <Card>
        {!goals?.length ? (
          <EmptyState title="No goals yet" hint="Emergency fund, vacation, a new phone…" />
        ) : (
          goals.map((g) => (
            <View key={g.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.line }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={{ fontWeight: '700', color: t.text }}>{g.name}</Text>
                <Text style={{ color: g.pct >= 100 ? t.income : t.muted, fontWeight: '700', fontSize: 12 }}>{Math.min(g.pct, 999)}%</Text>
              </View>
              <ProgressBar pct={Math.min(g.pct, 100)} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, alignItems: 'center' }}>
                <MoneyText paise={g.savedPaise} size={13} />
                <Text style={{ color: t.muted, fontSize: 12 }}>of {formatMoney(g.targetPaise)}</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <Field
                  label=""
                  value={amounts[g.id] ?? ''}
                  onChangeText={(v) => setAmounts((m) => ({ ...m, [g.id]: v }))}
                  keyboardType="decimal-pad"
                  placeholder="Add ₹ amount"
                  compact
                />
                <Pressable
                  disabled={contribute.isPending || toPaise(amounts[g.id] ?? '') === null}
                  onPress={() => contribute.mutate({ id: g.id, amount: amounts[g.id] }, { onSuccess: () => setAmounts((m) => ({ ...m, [g.id]: '' })) })}
                  style={{ backgroundColor: t.primary, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' }}
                >
                  <Text style={{ color: t.onPrimary, fontWeight: '700', fontSize: 13 }}>Save</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </Card>
    </>
  );
}

function RecurringSection() {
  const t = useTheme();
  const { data: rules } = useRecurringRules();
  const runDue = useRunDueRecurring();
  return (
    <>
      <Section title="Recurring" action={runDue.isPending ? 'Posting…' : 'Post due now'} onAction={() => runDue.mutate()} />
      <Card>
        {!rules?.length ? (
          <EmptyState title="No recurring rules" hint="Rent, SIP, salary — add one above and it posts automatically when due" />
        ) : (
          rules.map((r) => (
            <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: t.line }}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={{ fontWeight: '600', color: t.text, fontSize: 14 }}>{r.title}</Text>
                <Text style={{ fontSize: 12, color: t.muted }}>
                  {r.frequency.toLowerCase()} · next {new Date(r.nextRunAt).toLocaleDateString()}
                </Text>
              </View>
              <MoneyText
                paise={r.amountPaise}
                size={14}
                signed={r.kind === 'INCOME' ? 'INCOME' : r.kind === 'EXPENSE' ? 'EXPENSE' : null}
                color={r.kind === 'INCOME' ? t.income : undefined}
              />
            </View>
          ))
        )}
        {!!runDue.data && runDue.data.postedCount > 0 && (
          <Text style={{ color: t.success, fontSize: 12.5, marginTop: 8 }}>✓ {runDue.data.postedCount} due item(s) posted</Text>
        )}
      </Card>
    </>
  );
}

export default function Finance() {
  const t = useTheme();
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'Budgets & goals', headerStyle: { backgroundColor: t.bg }, headerTintColor: t.text }} />
      <ScrollView keyboardShouldPersistTaps="handled">
        <BudgetsSection />
        <GoalsSection />
        <RecurringSection />
        <View style={{ height: 30 }} />
      </ScrollView>
    </Screen>
  );
}
