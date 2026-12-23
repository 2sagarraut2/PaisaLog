import React from 'react';
import { Text, View } from 'react-native';
import { useTheme, formatMoney } from '../theme/tokens';
import type { SeriesPoint } from '../hooks/queries';

/**
 * Grouped monthly income/expense bar chart built from plain Views:
 * zero native dependencies, so it renders identically in Expo Go and dev builds.
 * All math is integer paise; bars are scaled with BigInt ratios.
 */
export function MonthBarsChart({ data, height = 140 }: { data: SeriesPoint[]; height?: number }) {
  const t = useTheme();
  const max = data.reduce(
    (m, p) => (BigInt(p.incomePaise) > m ? BigInt(p.incomePaise) : BigInt(p.expensePaise) > m ? BigInt(p.expensePaise) : m),
    0n,
  );
  if (!data.length || max === 0n) {
    return <Text style={{ color: t.muted, fontSize: 13 }}>No data for this period yet.</Text>;
  }
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height, gap: 10 }}>
        {data.map((p) => {
          const income = BigInt(p.incomePaise);
          const expense = BigInt(p.expensePaise);
          const hIn = Number((income * 100n) / max);
          const hEx = Number((expense * 100n) / max);
          return (
            <View key={p.month} style={{ flex: 1, alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height }}>
                <View
                  style={{ width: 9, borderRadius: 4, minHeight: income > 0n ? 3 : 0, height: `${hIn}%`, backgroundColor: t.income }}
                />
                <View
                  style={{ width: 9, borderRadius: 4, minHeight: expense > 0n ? 3 : 0, height: `${hEx}%`, backgroundColor: t.expense }}
                />
              </View>
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
        {data.map((p) => (
          <Text key={p.month} style={{ flex: 1, textAlign: 'center', color: t.muted, fontSize: 10.5 }}>
            {monthLabel(p.month)}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 14, marginTop: 10 }}>
        <Legend color={t.income} label="Income" />
        <Legend color={t.expense} label="Expense" />
      </View>
    </View>
  );
}

/** Compact up/down trend line for the net-savings series (pure Views). */
export function NetTrend({ data }: { data: SeriesPoint[] }) {
  const t = useTheme();
  if (data.length < 2) return null;
  const last = BigInt(data[data.length - 1].netPaise);
  const prev = BigInt(data[data.length - 2].netPaise);
  const up = last >= prev;
  return (
    <Text style={{ fontSize: 12.5, color: t.muted }}>
      Net this month:{' '}
      <Text style={{ color: up ? t.income : t.expense, fontWeight: '700' }}>
        {up ? '▲' : '▼'} {formatMoney(last < 0n ? (-last).toString() : last.toString())}
      </Text>
    </Text>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: color }} />
      <Text style={{ fontSize: 11.5, color: t.muted }}>{label}</Text>
    </View>
  );
}

function monthLabel(key: string): string {
  const [y, m] = key.split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return names[Number(m) - 1] ?? `${m}/${y.slice(2)}`;
}
