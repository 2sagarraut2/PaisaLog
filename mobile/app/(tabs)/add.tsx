import React from 'react';
import { Alert, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Card, Section, MoneyText, ProgressBar, Button, EmptyState } from '../../src/components/ui';
import { useTheme, formatMoney } from '../../src/theme/tokens';
import { useSummary } from '../../src/hooks/queries';
import { useAuth } from '../../src/store/auth';

export default function AddHub() {
  const t = useTheme();
  const router = useRouter();
  const wsName = useAuth((s) => s.workspaces.find((w) => w.id === s.activeWorkspaceId)?.name ?? '');

  return (
    <Screen scroll>
      <Text style={{ fontSize: 22, fontWeight: '700', color: t.text, marginTop: 8, marginBottom: 4 }}>Add money entry</Text>
      <Text style={{ color: t.muted, fontSize: 13, marginBottom: 20 }}>{wsName}</Text>

      <Button title="✨  Quick add — just type it" onPress={() => router.push('/quick-entry')} />
      <Button title="🛒  Add expense" variant="ghost" onPress={() => router.push({ pathname: '/add-expense', params: { kind: 'EXPENSE' } })} />
      <Button title="💰  Add income" variant="ghost" onPress={() => router.push({ pathname: '/add-expense', params: { kind: 'INCOME' } })} />
      <Button title="⇄  Transfer between accounts" variant="ghost" onPress={() => router.push('/add-transfer')} />
      <Button
        title="🧾  Scan receipt"
        variant="ghost"
        onPress={() => Alert.alert('Not configured yet', 'Receipt scanning needs an OCR provider on the server (OCR_PROVIDER). Natural-language Quick add works today.')}
      />

      <View style={{ height: 12 }} />
      <Section title="Note" />
      <Card>
        <Text style={{ color: t.muted, fontSize: 13, lineHeight: 20 }}>
          Every entry posts through the API inside one database transaction with an idempotency key — replays and
          double taps can never create duplicate records.
        </Text>
      </Card>
    </Screen>
  );
}
