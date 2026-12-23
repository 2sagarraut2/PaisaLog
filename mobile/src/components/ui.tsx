import React from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TextInput, TextInputProps,
  View, ViewProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Theme, useTheme, formatMoney } from '../theme/tokens';

export function Screen({ children, scroll }: { children: React.ReactNode; scroll?: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
      {scroll ? <Scroll>{children}</Scroll> : <View style={{ padding: 16, flex: 1 }}>{children}</View>}
    </View>
  );
}

import { ScrollView } from 'react-native';
function Scroll({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 120, maxWidth: '100%', flexGrow: 1 }}>
      {children}
    </ScrollView>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewProps['style'] }) {
  const t = useTheme();
  return (
    <View style={[{ backgroundColor: t.card, borderRadius: t.radius, padding: 16, marginBottom: 16 }, style]}>
      {children}
    </View>
  );
}

export function Section({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 2, marginTop: 10, marginBottom: 10 }}>
      <Text style={{ fontSize: 16, fontWeight: '600', color: t.text }}>{title}</Text>
      {action && (
        <Pressable onPress={onAction} style={{ marginLeft: 'auto' }}>
          <Text style={{ color: t.accentText, fontWeight: '600', fontSize: 13 }}>{action} →</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Semibold tabular money text. Accepts paise (stringified BigInt) — formats Indian style. */
export function MoneyText({
  paise, size = 16, signed, color,
}: { paise: string | bigint; size?: number; signed?: 'EXPENSE' | 'INCOME' | null; color?: string }) {
  const t = useTheme();
  const prefix = signed === 'INCOME' ? '+' : signed === 'EXPENSE' ? '−' : '';
  return (
    <Text style={{ fontSize: size, fontWeight: '700', color: color ?? t.text, fontVariant: ['tabular-nums'] }}>
      {prefix}{formatMoney(paise)}
    </Text>
  );
}

export function Button({
  title, onPress, variant = 'primary', loading, disabled,
}: { title: string; onPress?: () => void; variant?: 'primary' | 'ghost'; loading?: boolean; disabled?: boolean }) {
  const t = useTheme();
  const primary = variant === 'primary';
  return (
    <Pressable
      onPress={onPress}
      disabled={loading || disabled}
      style={{
        backgroundColor: primary ? t.primary : t.chip,
        borderRadius: t.radiusSm, paddingVertical: 15, alignItems: 'center', marginBottom: 10,
        opacity: loading || disabled ? 0.45 : 1,
      }}
    >
      {loading
        ? <ActivityIndicator color={primary ? t.onPrimary : t.text} />
        : <Text style={{ color: primary ? t.onPrimary : t.text, fontWeight: '600', fontSize: 15 }}>{title}</Text>}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string; secure?: boolean; compact?: boolean }) {
  const t = useTheme();
  const { label, secure, compact, style, ...rest } = props;
  return (
    <View style={{ marginBottom: compact ? 0 : 14 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: t.muted, marginBottom: 6, textTransform: 'uppercase' }}>
        {label}
      </Text>
      <TextInput
        placeholderTextColor={t.muted}
        secureTextEntry={secure}
        {...rest}
        style={[
          {
            backgroundColor: t.chip, borderRadius: t.radiusSm, paddingHorizontal: 14, paddingVertical: 13,
            color: t.text, fontSize: 15,
          },
          style,
        ]}
      />
    </View>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 15, paddingVertical: 8, borderRadius: 999, marginRight: 8,
        backgroundColor: active ? t.primary : t.card, borderWidth: 1, borderColor: active ? t.primary : t.line,
      }}
    >
      <Text style={{ fontSize: 13, fontWeight: '600', color: active ? t.onPrimary : t.muted }}>{label}</Text>
    </Pressable>
  );
}

export function ProgressBar({ pct, danger, neutral }: { pct: number; danger?: boolean; neutral?: boolean }) {
  const t = useTheme();
  const color = neutral ? t.text : danger || pct >= 100 ? t.danger : pct >= 75 ? t.warning : t.success;
  return (
    <View style={{ height: 8, borderRadius: 5, backgroundColor: t.barTrack, overflow: 'hidden' }}>
      <View style={{ height: 8, borderRadius: 5, width: `${Math.min(100, pct)}%`, backgroundColor: color }} />
    </View>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40 }}>
      <Text style={{ color: t.text, fontWeight: '600' }}>{title}</Text>
      {hint && <Text style={{ color: t.muted, fontSize: 13, marginTop: 4 }}>{hint}</Text>}
    </View>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  const t = useTheme();
  if (!error) return null;
  // @ts-expect-error axios shape
  const msg: string = error?.response?.data?.message ?? 'Something went wrong';
  return (
    <Text style={{ color: t.danger, fontSize: 13, marginBottom: 12 }}>
      {Array.isArray(msg) ? msg.join('; ') : msg}
    </Text>
  );
}

export const styles = StyleSheet.create({});
export type { Theme };
