import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Screen, Field, Button, ErrorNote, Chip } from '../src/components/ui';
import { useTheme } from '../src/theme/tokens';
import { toPaise } from '../src/api/money';
import { goBack } from '../src/navigation';
import { useCreateAccount } from '../src/hooks/queries';

const TYPES = [
  { id: 'SAVINGS', label: 'Savings' },
  { id: 'CURRENT', label: 'Current' },
  { id: 'CASH', label: 'Cash' },
  { id: 'CREDIT_CARD', label: 'Credit card' },
  { id: 'WALLET', label: 'Wallet' },
  { id: 'FIXED_DEPOSIT', label: 'Fixed deposit' },
  { id: 'OTHER', label: 'Other' },
] as const;

const COLORS = ['#0052B8', '#2E77D0', '#64748B', '#059669', '#B91C1C', '#7C3AED', '#111111'];

export default function AddAccount() {
  const t = useTheme();
  const create = useCreateAccount();
  const [name, setName] = useState('');
  const [bank, setBank] = useState('');
  const [type, setType] = useState<string>('SAVINGS');
  const [opening, setOpening] = useState('');
  const [min, setMin] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [billDay, setBillDay] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [color, setColor] = useState(COLORS[0]);

  const openingValid = opening === '' || toPaise(opening) !== null;
  const isCard = type === 'CREDIT_CARD';
  const daysValid = [billDay, dueDay].every((d) => d === '' || (Number(d) >= 1 && Number(d) <= 28));
  const canSubmit = !!name.trim() && openingValid && daysValid && (!isCard || creditLimit === '' || toPaise(creditLimit) !== null) && !create.isPending;

  const submit = () => {
    if (!canSubmit) return;
    create.mutate(
      {
        name: name.trim(),
        bankName: bank.trim() || undefined,
        type,
        openingBalance: opening || '0',
        minBalance: min || undefined,
        ...(isCard
          ? {
              ...(creditLimit ? { creditLimit } : {}),
              billDay: billDay ? Number(billDay) : undefined,
              dueDay: dueDay ? Number(dueDay) : undefined,
            }
          : {}),
        color,
      },
      { onSuccess: () => goBack() },
    );
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'New account', headerStyle: { backgroundColor: t.bg }, headerTintColor: t.text }} />
      <ScrollView keyboardShouldPersistTaps="handled">
        <Field label="Account name" value={name} onChangeText={setName} placeholder="e.g. HDFC Savings" />
        <Field label="Bank / institution (optional)" value={bank} onChangeText={setBank} placeholder="e.g. HDFC Bank" />

        <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginBottom: 6, textTransform: 'uppercase' }}>Type</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {TYPES.map((x) => (
            <Chip key={x.id} label={x.label} active={type === x.id} onPress={() => setType(x.id)} />
          ))}
        </View>

        <Field label="Opening balance (INR)" value={opening} onChangeText={setOpening} keyboardType="decimal-pad" placeholder="0.00" />
        {isCard && (
          <>
            <Field label="Credit limit (INR)" value={creditLimit} onChangeText={setCreditLimit} keyboardType="decimal-pad" placeholder="100000" />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Field label="Bill day (1-28)" value={billDay} onChangeText={setBillDay} keyboardType="number-pad" placeholder="5" />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Due day (1-28)" value={dueDay} onChangeText={setDueDay} keyboardType="number-pad" placeholder="20" />
              </View>
            </View>
            {!!billDay && !daysValid && (
              <Text style={{ color: t.danger, fontSize: 12, marginBottom: 8 }}>Bill/due day must be between 1 and 28.</Text>
            )}
          </>
        )}
        <Field label="Low-balance alert below (optional)" value={min} onChangeText={setMin} keyboardType="decimal-pad" placeholder="e.g. 10000" />

        <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginBottom: 8, textTransform: 'uppercase' }}>Color</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 18 }}>
          {COLORS.map((c) => (
            <Chip key={c} label="   " active={color === c} onPress={() => setColor(c)} />
          ))}
        </View>

        <View style={{ backgroundColor: t.chip, borderRadius: 12, padding: 12, marginBottom: 12 }}>
          <Text style={{ fontSize: 12.5, color: t.muted, lineHeight: 19 }}>
            🔒 Never store internet-banking passwords, PINs or CVVs here — this app never asks for them.
          </Text>
        </View>

        <ErrorNote error={create.error} />
        <Button title="Create account" onPress={submit} loading={create.isPending} />
        <Button variant="ghost" title="Cancel" onPress={() => goBack()} />
      </ScrollView>
    </Screen>
  );
}
