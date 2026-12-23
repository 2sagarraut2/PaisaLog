import React, { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Screen, Card, Section } from '../../src/components/ui';
import { useTheme } from '../../src/theme/tokens';
import { useThemePref } from '../../src/theme/themePref';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/store/auth';
import { useMembers, useInviteMember, useMyInvitations, useAcceptInvitation, useNotifications, useMarkNotificationRead } from '../../src/hooks/queries';

function NotificationsSection() {
  const t = useTheme();
  const { data: notes } = useNotifications();
  const markRead = useMarkNotificationRead();
  const unread = (notes ?? []).filter((n) => !n.readAt);
  if (!notes?.length) return null;
  return (
    <>
      <Section title={`Notifications${unread.length ? ` (${unread.length} new)` : ''}`} />
      <Card>
        {notes.slice(0, 8).map((n) => (
          <Pressable
            key={n.id}
            onPress={() => !n.readAt && markRead.mutate(n.id)}
            style={{ flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: t.line }}
          >
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={{ color: n.readAt ? t.muted : t.text, fontWeight: n.readAt ? '400' : '700', fontSize: 14 }}>{n.title}</Text>
              <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>{n.body}</Text>
            </View>
            {!n.readAt && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.primary, marginTop: 6 }} />}
          </Pressable>
        ))}
      </Card>
    </>
  );
}

function MembersSection() {
  const t = useTheme();
  const isAdmin = useAuth((s) => s.workspaces.find((w) => w.id === s.activeWorkspaceId)?.role.name === 'Admin');
  const refreshWorkspaces = useAuth((s) => s.bootstrap);
  const { data: members } = useMembers(isAdmin);
  const { data: myInvites } = useMyInvitations();
  const invite = useInviteMember();
  const accept = useAcceptInvitation();
  const [email, setEmail] = useState('');

  return (
    <>
      {!!myInvites?.length && (
        <>
          <Section title={`Pending invitations (${myInvites.length})`} />
          <Card>
            {myInvites.map((inv) => (
              <View key={inv.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.line }}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text style={{ color: t.text, fontWeight: '600' }}>{inv.workspace?.name}</Text>
                  <Text style={{ color: t.muted, fontSize: 12 }}>as {inv.role}</Text>
                </View>
                <Pressable
                  disabled={accept.isPending}
                  onPress={() => accept.mutate(inv.token, { onSuccess: () => refreshWorkspaces() })}
                  style={{ backgroundColor: t.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 }}
                >
                  <Text style={{ color: t.onPrimary, fontWeight: '700', fontSize: 13 }}>{accept.isPending ? '…' : 'Accept'}</Text>
                </Pressable>
              </View>
            ))}
          </Card>
        </>
      )}

      {isAdmin && (
        <>
          <Section title="Workspace members" />
          <Card>
            {members?.members.map((m) => (
              <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: t.line }}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={{ color: t.text, fontWeight: '600', fontSize: 14 }} numberOfLines={1}>{m.user.name}</Text>
                  <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={1} ellipsizeMode="middle">{m.user.email}</Text>
                </View>
                <Text style={{ color: m.status === 'ACTIVE' ? t.success : t.warning, fontSize: 12, fontWeight: '700', marginRight: 8 }}>
                  {m.status}
                </Text>
                <Text style={{ color: t.muted, fontSize: 12 }}>{m.role.name}</Text>
              </View>
            ))}
            {members?.invitations.map((inv) => (
              <View key={inv.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: t.line }}>
                <Text style={{ color: t.muted, flex: 1, marginRight: 6 }} numberOfLines={1} ellipsizeMode="middle">{inv.email} · invited as {inv.role}</Text>
                <Text style={{ color: t.warning, fontSize: 12, fontWeight: '700' }}>PENDING</Text>
              </View>
            ))}
            <View style={{ flexDirection: 'row', marginTop: 12, gap: 8 }}>
              <TextInput
                placeholder="invite@email.com"
                placeholderTextColor={t.muted}
                autoCapitalize="none"
                value={email}
                onChangeText={setEmail}
                style={{ flex: 1, backgroundColor: t.chip, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: t.text, fontSize: 14 }}
              />
              <Pressable
                disabled={invite.isPending || !email.includes('@')}
                onPress={() => invite.mutate({ email: email.trim() }, { onSuccess: () => setEmail('') })}
                style={{ backgroundColor: t.primary, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' }}
              >
                <Text style={{ color: t.onPrimary, fontWeight: '700', fontSize: 13 }}>{invite.isPending ? '…' : 'Invite'}</Text>
              </Pressable>
            </View>
            {!!invite.error && (
              // @ts-expect-error axios shape
              <Text style={{ color: t.danger, fontSize: 12, marginTop: 8 }}>{String(invite.error?.response?.data?.message ?? 'Invite failed')}</Text>
            )}
          </Card>
        </>
      )}
    </>
  );
}

export default function Profile() {
  const t = useTheme();
  const router = useRouter();
  const { pref, setPref } = useThemePref();
  const { user, workspaces, activeWorkspaceId, switchWorkspace, logout } = useAuth();
  const active = workspaces.find((w) => w.id === activeWorkspaceId);

  return (
    <Screen scroll>
      <Card style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
        <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: t.onPrimary, fontSize: 20, fontWeight: '800' }}>{(user?.name ?? '?').slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={{ marginLeft: 14, flex: 1 }}>
          <Text style={{ fontWeight: '700', fontSize: 17, color: t.text }}>{user?.name}</Text>
          <Text style={{ fontSize: 13, color: t.muted }}>{user?.email}</Text>
          <Text style={{ fontSize: 12, color: t.success, fontWeight: '700', marginTop: 2 }}>{active?.role.name}</Text>
        </View>
      </Card>

      {workspaces.length > 1 && (
        <>
          <Section title="Workspaces" />
          <Card>
            {workspaces.map((w) => (
              <Pressable
                key={w.id}
                onPress={() => switchWorkspace(w.id)}
                style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.line }}
              >
                <Text style={{ color: w.id === activeWorkspaceId ? t.accentText : t.text, fontWeight: w.id === activeWorkspaceId ? '700' : '500' }}>
                  {w.name}  ·  {w.role.name}
                </Text>
              </Pressable>
            ))}
          </Card>
        </>
      )}

      <NotificationsSection />

      <Section title="Workspace" />
      <MembersSection />

      <Section title="Preferences & tools" />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4, flexWrap: 'wrap', rowGap: 8 }}>
          <Text style={{ color: t.text, fontSize: 14.5, flexShrink: 1, marginRight: 6 }}>🌙 Theme</Text>
          {(['system', 'light', 'dark'] as const).map((p) => (
            <Pressable
              key={p}
              onPress={() => setPref(p)}
              style={{
                paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, marginLeft: 6,
                backgroundColor: pref === p ? t.primary : t.chip,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: pref === p ? t.onPrimary : t.muted, textTransform: 'capitalize' }}>{p}</Text>
            </Pressable>
          ))}
        </View>
        {[
          ['₹', 'Currency & timezone', 'INR · device timezone', null],
          ['🎯', 'Budgets, goals & recurring', 'Finance tab', () => router.push('/finance')],
          ['📜', 'Audit history', 'Activity tab', () => router.push('/(tabs)/transactions')],
        ].map(([icon, title, sub, action]) => (
          <Pressable
            key={title as string}
            onPress={action as (() => void) | undefined}
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, borderTopColor: t.line }}
          >
            <Text style={{ fontSize: 17, marginRight: 12 }}>{icon as string}</Text>
            <Text style={{ color: t.text, fontSize: 14.5, flex: 1 }}>{title as string}</Text>
            <Text style={{ color: t.muted, fontSize: 12 }}>{sub as string}</Text>
          </Pressable>
        ))}
      </Card>

      <Pressable
        onPress={() => Alert.alert('Sign out?', 'You will need to log in again.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign out', style: 'destructive', onPress: () => logout() },
        ])}
        style={{ alignItems: 'center', padding: 15, borderRadius: 14, backgroundColor: t.card, marginTop: 6 }}
      >
        <Text style={{ color: t.danger, fontWeight: '600' }}>Sign out</Text>
      </Pressable>
    </Screen>
  );
}
