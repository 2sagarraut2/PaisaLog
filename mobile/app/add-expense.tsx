import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Screen, Field, Button, ErrorNote, Chip } from '../src/components/ui';
import { useTheme, formatMoney } from '../src/theme/tokens';
import { toPaise } from '../src/api/money';
import { goBack } from '../src/navigation';
import { useAccounts, useCategories, useCreateTransaction } from '../src/hooks/queries';

export default function AddExpense() {
  const t = useTheme();
  const { kind: kindParam } = useLocalSearchParams<{ kind?: string }>();
  const kind = kindParam === 'INCOME' ? 'INCOME' : 'EXPENSE';

  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splits, setSplits] = useState<{ categoryId: string; amount: string }[]>([]);
  const [tags, setTags] = useState('');

  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories(kind);
  const create = useCreateTransaction();

  const amountPaise = useMemo(() => toPaise(amount), [amount]);
  const splitTotal = useMemo(
    () => splits.reduce((s, x) => s + (toPaise(x.amount) ?? 0n), 0n),
    [splits],
  );
  const splitsValid = !splitOpen || (amountPaise !== null && splitTotal === amountPaise);
  const canSubmit =
    !!amountPaise && amountPaise > 0n && !!title.trim() && !!accountId && splitsValid && !create.isPending;

  const submit = () => {
    if (!canSubmit) return;
    create.mutate(
      {
        kind,
        title: title.trim(),
        amount: amount.replace(/,/g, ''),
        accountId,
        categoryId: splitOpen ? undefined : categoryId ?? undefined,
        splits: splitOpen ? splits : undefined,
        tags: tags.split(/[\s,]+/).filter(Boolean).map((x) => x.replace(/^#/, '')),
        occurredAt: new Date().toISOString(),
      },
      { onSuccess: () => goBack() },
    );
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: kind === 'INCOME' ? 'Add income' : 'Add expense', headerStyle: { backgroundColor: t.bg }, headerTintColor: t.text }} />
      <ScrollView keyboardShouldPersistTaps="handled">
        <Field
          label="Amount (INR)"
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="0.00"
          style={{ fontSize: 28, fontWeight: '700', textAlign: 'center', paddingVertical: 16 }}
        />
        <Field label="Title" value={title} onChangeText={setTitle} placeholder={kind === 'INCOME' ? 'e.g. Freelance payment' : 'e.g. Weekly groceries'} />

        <Picker label={kind === 'INCOME' ? 'Deposit into' : 'Account'} options={(accounts ?? []).map((a) => ({ id: a.id, label: `${a.name} · ${formatMoney(a.currentBalance)}` }))} value={accountId} onChange={setAccountId} />
        <Picker label={kind === 'INCOME' ? 'Source category' : 'Category'} options={(categories ?? []).map((c) => ({ id: c.id, label: c.name }))} value={categoryId} onChange={setCategoryId} />

        {kind === 'EXPENSE' && (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <Text style={{ color: t.text, fontWeight: '500' }}>Split across categories</Text>
              <Pressable onPress={() => setSplitOpen(!splitOpen)}>
                <View style={{ width: 46, height: 26, borderRadius: 13, backgroundColor: splitOpen ? t.primary : t.chip, justifyContent: 'center' }}>
                  <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: t.card, marginLeft: splitOpen ? 23 : 3 }} />
                </View>
              </Pressable>
            </View>
            {splitOpen && (
              <View style={{ backgroundColor: t.card, borderRadius: 14, padding: 12, marginBottom: 12 }}>
                {splits.map((s, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                    <View style={{ flex: 3 }}>
                      <Picker label="" compact options={(categories ?? []).map((c) => ({ id: c.id, label: c.name }))} value={s.categoryId} onChange={(v) => setSplits(splits.map((x, j) => (j === i ? { ...x, categoryId: v ?? '' } : x)))} />
                    </View>
                    <View style={{ flex: 2 }}>
                      <Field label="" compact value={s.amount} keyboardType="decimal-pad" onChangeText={(v) => setSplits(splits.map((x, j) => (j === i ? { ...x, amount: v } : x)))} />
                    </View>
                  </View>
                ))}
                <Pressable onPress={() => setSplits([...splits, { categoryId: categories?.[0]?.id ?? '', amount: '' }])}>
                  <Text style={{ color: t.accentText, fontWeight: '600', fontSize: 13 }}>＋ Add split line</Text>
                </Pressable>
                <Text style={{ marginTop: 10, fontWeight: '700', fontSize: 13, color: splitsValid ? t.success : t.danger }}>
                  {splitOpen ? `Splits ${formatMoney(splitTotal)} ${splitsValid ? '=' : '≠'} amount ${amountPaise ? formatMoney(amountPaise) : '0'}` : ''}
                </Text>
              </View>
            )}
          </>
        )}

        <Field label="Tags" value={tags} onChangeText={setTags} placeholder="#weekend #reimbursable" />
        <ErrorNote error={create.error} />
        <Button title={kind === 'INCOME' ? 'Save income' : 'Save expense'} onPress={submit} loading={create.isPending} />
        <Button variant="ghost" title="Cancel" onPress={() => goBack()} />
        <Text style={{ color: t.muted, fontSize: 11.5, textAlign: 'center', marginTop: 8 }}>
          Posts atomically with an idempotency key — double taps can’t duplicate it.
        </Text>
      </ScrollView>
    </Screen>
  );
}

function Picker({
  label, options, value, onChange, compact,
}: { label: string; options: { id: string; label: string }[]; value: string | null; onChange: (v: string | null) => void; compact?: boolean }) {
  const t = useTheme();
  const selected = options.find((o) => o.id === value);
  return (
    <View style={{ marginBottom: compact ? 0 : 14 }}>
      {!!label && (
        <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginBottom: 6, textTransform: 'uppercase' }}>{label}</Text>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {options.map((o) => (
          <Chip key={o.id} label={o.label} active={o.id === value} onPress={() => onChange(o.id)} />
        ))}
        {options.length === 0 && <Text style={{ color: t.muted, fontSize: 13 }}>Nothing available yet</Text>}
      </ScrollView>
      {!compact && !selected && value === null && <Text style={{ color: t.warning, fontSize: 12, marginTop: 4 }}>Select one</Text>}
    </View>
  );
}
