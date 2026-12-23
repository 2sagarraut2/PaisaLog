import React, { useState } from 'react';
import { Alert, FlatList, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen, Chip, Card, MoneyText, EmptyState } from '../../src/components/ui';
import { useTheme } from '../../src/theme/tokens';
import { useTransactions, useReverseTransaction, Txn } from '../../src/hooks/queries';

const KIND_LABEL: Record<string, { label: string; signed: 'EXPENSE' | 'INCOME' | null }> = {
  EXPENSE: { label: '', signed: 'EXPENSE' },
  INCOME: { label: '', signed: 'INCOME' },
  TRANSFER: { label: 'TRANSFER', signed: null },
  REVERSAL: { label: 'REVERSAL', signed: null },
};

export default function Transactions() {
  const t = useTheme();
  const params = useLocalSearchParams<{ categoryId?: string; cname?: string }>();
  const [tab, setTab] = useState<'ALL' | 'EXPENSE' | 'INCOME' | 'TRANSFER'>('ALL');
  const [search, setSearch] = useState('');
  const { data, isPending, refetch } = useTransactions({
    kind: tab === 'ALL' ? undefined : tab,
    search: search || undefined,
    categoryId: params.categoryId,
  });
  const reverse = useReverseTransaction();

  const onLongPress = (txn: Txn) => {
    if (txn.kind === 'TRANSFER' || txn.kind === 'REVERSAL') return;
    Alert.alert('Reverse transaction?', `“${txn.title}” will be reversed with an offsetting entry. The original stays on record.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reverse', style: 'destructive', onPress: () => reverse.mutate(txn.id) },
    ]);
  };

  return (
    <Screen>
      <TextInput
        placeholder="Search title, tag, description…"
        placeholderTextColor={t.muted}
        value={search}
        onChangeText={setSearch}
        style={{ backgroundColor: t.card, borderRadius: 14, borderWidth: 1, borderColor: t.line, paddingHorizontal: 14, paddingVertical: 12, color: t.text, marginBottom: 12 }}
      />
      <View style={{ flexDirection: 'row', marginBottom: 12 }}>
        {(['ALL', 'EXPENSE', 'INCOME', 'TRANSFER'] as const).map((k) => (
          <Chip key={k} label={k === 'ALL' ? 'All' : k[0] + k.slice(1).toLowerCase()} active={tab === k} onPress={() => setTab(k)} />
        ))}
      </View>

      {!!params.categoryId && (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <Text style={{ color: t.muted, fontSize: 13, flex: 1 }}>
            Filtered to <Text style={{ color: t.text, fontWeight: '700' }}>{params.cname ?? 'category'}</Text>
          </Text>
          <Text
            onPress={() => router.replace({ pathname: '/transactions', params: {} })}
            style={{ color: t.primary, fontSize: 13, fontWeight: '700' }}
          >
            Clear ✕
          </Text>
        </View>
      )}

      <FlatList
        data={data?.items ?? []}
        keyExtractor={(x) => x.id}
        refreshing={isPending}
        onRefresh={() => refetch()}
        ListEmptyComponent={<EmptyState title="No transactions" hint="Long-press an entry to reverse it" />}
        renderItem={({ item }) => {
          const meta = KIND_LABEL[item.kind] ?? { label: item.kind, signed: null };
          return (
            <Card style={{ padding: 14, marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text style={{ fontWeight: '600', color: t.text, fontSize: 14.5 }} numberOfLines={1}>
                    {item.title}
                    {meta.label ? `  ·${meta.label}` : ''}
                  </Text>
                  <Text style={{ fontSize: 12, color: t.muted, marginTop: 2 }}>
                    {item.category?.name ?? (item.kind === 'TRANSFER' ? 'Between accounts' : 'Uncategorized')}
                    {item.paymentMethod ? ` · ${item.paymentMethod}` : ''} · {new Date(item.occurredAt).toLocaleDateString()}
                  </Text>
                </View>
                <MoneyText paise={item.amountPaise} signed={meta.signed} color={meta.signed === 'INCOME' ? t.income : undefined} />
              </View>
            </Card>
          );
        }}
      />
    </Screen>
  );
}
