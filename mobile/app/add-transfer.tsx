import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Screen, Field, Button, ErrorNote, Chip } from '../src/components/ui';
import { useTheme, formatMoney } from '../src/theme/tokens';
import { toPaise } from '../src/api/money';
import { goBack } from '../src/navigation';
import { useAccounts, useCreateTransfer } from '../src/hooks/queries';

export default function AddTransfer() {
  const t = useTheme();
  const { data: accounts } = useAccounts();
  const create = useCreateTransfer();

  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');

  const amountPaise = useMemo(() => toPaise(amount), [amount]);
  const from = accounts?.find((a) => a.id === fromId);
  const to = accounts?.find((a) => a.id === toId);

  const valid =
    !!amountPaise && amountPaise > 0n && !!from && !!to && from.id !== to.id &&
    (!from.minBalance || BigInt(from.currentBalance) - amountPaise >= BigInt(from.minBalance)) &&
    !create.isPending;

  const submit = () => {
    if (!valid) return;
    create.mutate(
      {
        fromAccountId: from!.id,
        toAccountId: to!.id,
        amount: amount.replace(/,/g, ''),
        reference: reference || undefined,
        note: note || undefined,
      },
      { onSuccess: () => goBack() },
    );
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'Transfer money', headerStyle: { backgroundColor: t.bg }, headerTintColor: t.text }} />
      <ScrollView keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginBottom: 6, textTransform: 'uppercase' }}>From</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
          {(accounts ?? []).map((a) => (
            <Chip key={a.id} label={`${a.name} · ${formatMoney(a.currentBalance)}`} active={a.id === fromId} onPress={() => setFromId(a.id)} />
          ))}
        </ScrollView>
        <Text style={{ textAlign: 'center', color: t.muted, fontSize: 18, marginVertical: 6 }}>↓</Text>
        <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginBottom: 6, textTransform: 'uppercase' }}>To</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
          {(accounts ?? []).map((a) => (
            <Chip key={a.id} label={`${a.name} · ${formatMoney(a.currentBalance)}`} active={a.id === toId} onPress={() => setToId(a.id)} />
          ))}
        </ScrollView>

        <Field
          label="Amount (INR)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00"
          style={{ fontSize: 28, fontWeight: '700', textAlign: 'center', paddingVertical: 16 }}
        />
        <Field label="Reference no. (optional)" value={reference} onChangeText={setReference} placeholder="UTR / ref" />
        <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. Monthly savings move" />

        {from && to && from.id !== to.id && amountPaise !== null && (
          <View style={{ backgroundColor: t.chip, borderRadius: 12, padding: 12, marginBottom: 12 }}>
            <Text style={{ fontSize: 12.5, color: t.muted, lineHeight: 20 }}>
              <Text style={{ color: t.text, fontWeight: '700' }}>Preview: </Text>
              {from.name} {formatMoney(from.currentBalance)} → <Text style={{ color: t.expense, fontWeight: '700' }}>{formatMoney(BigInt(from.currentBalance) - amountPaise)}</Text>
              {'  ·  '}{to.name} {formatMoney(to.currentBalance)} → <Text style={{ color: t.income, fontWeight: '700' }}>{formatMoney(BigInt(to.currentBalance) + amountPaise)}</Text>
              {'\n'}Both sides post in one database transaction — never partially.
              Transfers are excluded from income & expense totals.
            </Text>
            {from.minBalance && BigInt(from.currentBalance) - amountPaise < BigInt(from.minBalance) && (
              <Text style={{ color: t.danger, fontWeight: '700', marginTop: 6 }}>
                ⚠ Would drop {from.name} below its minimum balance
              </Text>
            )}
            {from.currency !== to.currency && (
              <Text style={{ color: t.danger, fontWeight: '700', marginTop: 6 }}>
                ⚠ Cross-currency transfers are not enabled yet
              </Text>
            )}
          </View>
        )}

        <ErrorNote error={create.error} />
        <Button title="Confirm transfer" onPress={submit} loading={create.isPending} />
        <Button variant="ghost" title="Cancel" onPress={() => goBack()} />
      </ScrollView>
    </Screen>
  );
}
