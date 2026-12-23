import React, { useMemo, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen, Card, Section, MoneyText, ProgressBar, EmptyState, Button, Chip, ErrorNote } from '../../src/components/ui';
import { MonthBarsChart, NetTrend } from '../../src/components/charts';
import { useTheme } from '../../src/theme/tokens';
import { useReportSeries, useReportByCategory, useExportCsv } from '../../src/hooks/queries';

type RangeKey = 'MONTH' | 'Q3' | 'Q6' | 'Y12';

const RANGES: { key: RangeKey; label: string; months: number }[] = [
  { key: 'MONTH', label: 'This month', months: 3 },
  { key: 'Q3', label: '3 months', months: 3 },
  { key: 'Q6', label: '6 months', months: 6 },
  { key: 'Y12', label: '12 months', months: 12 },
];

function rangeBounds(key: RangeKey): { from: string; to: string } {
  const to = new Date();
  const from = new Date();
  if (key === 'MONTH') from.setUTCDate(1);
  else from.setUTCMonth(from.getUTCMonth() - { Q3: 3, Q6: 6, Y12: 12 }[key as Exclude<RangeKey, 'MONTH'>]);
  from.setUTCHours(0, 0, 0, 0);
  return { from: from.toISOString(), to: new Date(to.getTime() + 86400_000).toISOString() };
}

export default function Reports() {
  const t = useTheme();
  const [range, setRange] = useState<RangeKey>('Q3');
  const bounds = useMemo(() => rangeBounds(range), [range]);
  const months = RANGES.find((r) => r.key === range)!.months;

  const { data: series } = useReportSeries(months);
  const { data: cats } = useReportByCategory({ ...bounds, kind: 'EXPENSE' });
  const exportCsv = useExportCsv();

  const windowPoints = useMemo(() => {
    if (!series) return [];
    // For the selected range, show only months inside the window.
    const fromMonth = bounds.from.slice(0, 7);
    return series.filter((p) => p.month >= fromMonth);
  }, [series, bounds.from]);

  const totals = useMemo(() => {
    const income = windowPoints.reduce((s, p) => s + BigInt(p.incomePaise), 0n);
    const expense = windowPoints.reduce((s, p) => s + BigInt(p.expensePaise), 0n);
    return { income, expense, net: income - expense };
  }, [windowPoints]);

  const share = async () => {
    try {
      const csv = await exportCsv.mutateAsync({ from: bounds.from, to: bounds.to });
      await Share.share({ message: csv, title: 'PaisaLog export' });
    } catch {
      /* user dismissed or export failed — ErrorNote below covers failures */
    }
  };

  return (
    <Screen scroll>
      <Text style={{ fontSize: 22, fontWeight: '700', color: t.text, marginTop: 8, marginBottom: 12 }}>Reports</Text>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        {RANGES.map((r) => (
          <Chip key={r.key} label={r.label} active={range === r.key} onPress={() => setRange(r.key)} />
        ))}
      </View>

      <Section title="Income vs expenses" />
      <Card>
        <MonthBarsChart data={windowPoints} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>
          <View>
            <Text style={{ fontSize: 11, color: t.muted, textTransform: 'uppercase' }}>In</Text>
            <MoneyText paise={totals.income.toString()} size={16} color={t.income} />
          </View>
          <View>
            <Text style={{ fontSize: 11, color: t.muted, textTransform: 'uppercase' }}>Out</Text>
            <MoneyText paise={totals.expense.toString()} size={16} color={t.expense} />
          </View>
          <View>
            <Text style={{ fontSize: 11, color: t.muted, textTransform: 'uppercase' }}>Net</Text>
            <MoneyText paise={totals.net.toString()} size={16} color={totals.net >= 0n ? t.success : t.danger} />
          </View>
        </View>
        <View style={{ marginTop: 10 }}>
          <NetTrend data={windowPoints} />
        </View>
      </Card>

      <Section title="Where the money went" action={range === 'MONTH' ? 'this month' : `${months} mo`} />
      <Card>
        {!cats?.length ? (
          <EmptyState title="Nothing to chart yet" hint="Add some expenses first" />
        ) : (
          cats.map((c) => (
            <View key={c.categoryId ?? c.name} style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={{ fontSize: 13.5, fontWeight: '600', color: t.text }}>
                  {c.name}
                  <Text style={{ color: t.muted, fontWeight: '400', fontSize: 11.5 }}>  {c.pct}%</Text>
                </Text>
                <MoneyText paise={c.amountPaise} size={13} color={t.muted} />
              </View>
              <ProgressBar pct={c.pct} neutral />
              {!!c.categoryId && (
                <Text
                  onPress={() => router.push({ pathname: '/transactions', params: { categoryId: c.categoryId!, cname: c.name } })}
                  style={{ color: t.primary, fontSize: 12, marginTop: 5, alignSelf: 'flex-start' }}
                >
                  See {c.name} transactions ›
                </Text>
              )}
            </View>
          ))
        )}
      </Card>

      <Section title="Export" />
      <Card>
        <Text style={{ color: t.muted, fontSize: 13, lineHeight: 20, marginBottom: 12 }}>
          Download a spreadsheet-ready CSV for the selected period. Opens straight in Excel, Google Sheets or Numbers.
        </Text>
        <ErrorNote error={exportCsv.error} />
        <Button title="Export CSV" onPress={share} loading={exportCsv.isPending} />
      </Card>
    </Screen>
  );
}
