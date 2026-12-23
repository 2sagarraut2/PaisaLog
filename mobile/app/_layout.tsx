import React, { useEffect } from 'react';
import { View, ActivityIndicator, Platform } from 'react-native';
import { Stack, router, usePathname } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTheme } from '../src/theme/tokens';
import { loadThemePref } from '../src/theme/themePref';
import { useAuth } from '../src/store/auth';
import { flushOfflineQueue } from '../src/api/client';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

export default function RootLayout() {
  const t = useTheme();
  const bootstrap = useAuth((s) => s.bootstrap);
  const loading = useAuth((s) => s.loading);
  const user = useAuth((s) => s.user);
  const pathname = usePathname();

  useEffect(() => { void loadThemePref(); void bootstrap(); }, [bootstrap]);

  // Web preview mode: make the document behave like an app shell.
  // - lock viewport scaling so a stray pinch can't leave the page wider than
  //   the screen (which pans horizontally and pushes the tab bar out of view)
  // - viewport-fit=cover + dvh height so the bottom tab bar sits above the
  //   mobile browser's toolbar instead of behind it
  // - clip any residual document-level horizontal overflow
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta) meta.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
    const id = 'paisalog-web-shell';
    if (document.getElementById(id)) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = `
      html, body { max-width: 100%; overflow-x: hidden; overscroll-behavior-x: none; }
      #root { height: 100vh !important; height: 100dvh !important; max-width: 100%; overflow-x: hidden; }
      /* keep the bottom tab bar clear of the home-indicator notch (viewport-fit=cover) */
      [role="tablist"] { padding-bottom: env(safe-area-inset-bottom, 0px); }
    `;
    document.head.appendChild(style);
  }, []);

  // Auth-aware routing: the session is the source of truth for where you belong.
  useEffect(() => {
    if (loading) return;
    const onLogin = pathname === '/login' || pathname === '/';
    if (user && onLogin) router.replace('/(tabs)');
    if (!user && !onLogin) router.replace('/login');
  }, [loading, user, pathname]);

  // Replay anything written while offline as soon as we're logged back in;
  // a successful replay means cached data may be stale → refetch everything.
  useEffect(() => {
    if (!user) return;
    void flushOfflineQueue().then((n) => {
      if (n > 0) void queryClient.invalidateQueries();
    });
  }, [user]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={t.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
          <Stack.Screen name="login" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="add-expense" options={{ presentation: 'modal' }} />
          <Stack.Screen name="add-transfer" options={{ presentation: 'modal' }} />
          <Stack.Screen name="add-account" options={{ presentation: 'modal' }} />
          <Stack.Screen name="finance" />
          <Stack.Screen name="quick-entry" options={{ presentation: 'modal' }} />
        </Stack>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
