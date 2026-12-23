import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../src/theme/tokens';

function Icon({ glyph, color }: { glyph: string; color: string }) {
  // tight lineHeight so the glyph box doesn't eat the whole 48px tab bar
  return <Text style={{ fontSize: 20, lineHeight: 22, color }}>{glyph}</Text>;
}

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.accentText,
        tabBarInactiveTintColor: t.muted,
        tabBarStyle: {
          backgroundColor: t.card, borderTopColor: t.line, paddingTop: 4,
          // fixed height (label was clipping in the default 48px bar); on iOS
          // a forced height replaces the automatic home-indicator inset
          height: 64 + (Platform.OS === 'ios' ? Math.max(insets.bottom, 0) : 0),
        },
        // small enough that "Activity"/"Reports" never clip on narrow phones
        // or with the OS font size raised
        tabBarLabelStyle: { fontSize: 11, lineHeight: 13, marginBottom: 0, maxWidth: '100%' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <Icon glyph="⌂" color={color} /> }} />
      <Tabs.Screen name="transactions" options={{ title: 'Activity', tabBarIcon: ({ color }) => <Icon glyph="⇄" color={color} /> }} />
      <Tabs.Screen
        name="add"
        options={{
          title: '',
          tabBarButton: (props) => (
            <Pressable
              onPress={() => {
                // React Navigation passes `onPress` on the custom tab button;
                // `onClick` only exists on web — calling it alone made the +
                // button a no-op. Prefer onPress, keep onClick as fallback.
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const p = props as any;
                (p.onPress ?? p.onClick)?.();
              }}
              style={{
                width: 58, height: 58, borderRadius: 29, marginTop: -24,
                backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center',
                borderWidth: 4, borderColor: t.bg,
                boxShadow: `0 10px 24px ${t.shadow}`,
              }}
            >
              <Text style={{ color: t.onPrimary, fontSize: 26, marginTop: Platform.OS === 'ios' ? -2 : 0 }}>＋</Text>
            </Pressable>
          ),
          tabBarIcon: () => null,
        }}
      />
      <Tabs.Screen name="reports" options={{ title: 'Reports', tabBarIcon: ({ color }) => <Icon glyph="▮" color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color }) => <Icon glyph="☺" color={color} /> }} />
    </Tabs>
  );
}
