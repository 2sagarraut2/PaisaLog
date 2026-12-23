import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Screen, Card, Section, EmptyState } from '../src/components/ui';
import { useTheme } from '../src/theme/tokens';
import { useNotifications, useMarkNotificationRead } from '../src/hooks/queries';
import { goBack } from '../src/navigation';

/** Backend deepLinks → screens that actually exist in this app. */
const LINK_MAP: Record<string, string> = { '/budgets': '/finance', '/recurring': '/finance', '/goals': '/finance' };

const KIND_ICON: Record<string, string> = {
  'budget.threshold': '⚠',
  'recurring.posted': '↻',
  'recurring.failed': '✕',
};

function timeAgo(iso: string, t: ReturnType<typeof useTheme>): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export default function Notifications() {
  const t = useTheme();
  const { data: notes, isPending } = useNotifications();
  const markRead = useMarkNotificationRead();
  const unread = (notes ?? []).filter((n) => !n.readAt);

  const markAll = () => unread.forEach((n) => markRead.mutate(n.id));

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: 'Notifications', headerStyle: { backgroundColor: t.bg }, headerTintColor: t.text }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
        <Text style={{ flex: 1, color: t.muted, fontSize: 13 }}>
          {unread.length ? `${unread.length} unread` : 'All caught up'}
        </Text>
        {unread.length > 0 && (
          <Pressable onPress={markAll} disabled={markRead.isPending} hitSlop={6}>
            <Text style={{ color: t.accentText, fontWeight: '700', fontSize: 13 }}>Mark all read</Text>
          </Pressable>
        )}
      </View>

      {isPending && <Text style={{ color: t.muted, marginTop: 20 }}>Loading…</Text>}
      {!isPending && !notes?.length && (
        <EmptyState title="No notifications" hint="Budget alerts and recurring-posting updates will appear here." />
      )}

      <Section title="Recent" />
      {(notes ?? []).map((n) => (
        <Pressable
          key={n.id}
          onPress={() => {
            if (!n.readAt) markRead.mutate(n.id);
            const to = n.deepLink ? LINK_MAP[n.deepLink] ?? n.deepLink : null;
            if (to) router.push(to as never);
            else goBack();
          }}
          style={{ backgroundColor: t.card, borderRadius: t.radius, borderWidth: 1, borderColor: n.readAt ? t.line : t.text, padding: 14, marginBottom: 10 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
            <Text style={{ fontSize: 16, marginRight: 8 }}>{KIND_ICON[n.kind] ?? '🔔'}</Text>
            <Text style={{ flex: 1, color: t.text, fontWeight: n.readAt ? '500' : '800', fontSize: 14.5 }}>{n.title}</Text>
            {!n.readAt && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.danger }} />}
          </View>
          <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>{n.body}</Text>
          <Text style={{ color: t.muted, fontSize: 11.5, marginTop: 6 }}>{timeAgo(n.createdAt, t)}</Text>
        </Pressable>
      ))}
    </Screen>
  );
}
