import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';
const ACCESS_KEY = 'paisalog.accessToken';
const REFRESH_KEY = 'paisalog.refreshToken';

// SecureStore is native-only. The web preview (browser demo mode) falls back to
// localStorage — acceptable for a preview, never for the shipped mobile app.
const isWeb = Platform.OS === 'web';
const webGet = (k: string) => Promise.resolve(typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null);
const webSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* preview */ } return Promise.resolve(); };
const webDel = (k: string) => { try { localStorage.removeItem(k); } catch { /* preview */ } return Promise.resolve(); };

export const tokenStore = {
  get access() { return isWeb ? webGet(ACCESS_KEY) : SecureStore.getItemAsync(ACCESS_KEY); },
  get refresh() { return isWeb ? webGet(REFRESH_KEY) : SecureStore.getItemAsync(REFRESH_KEY); },
  async set(accessToken: string, refreshToken: string) {
    if (isWeb) return webSet(ACCESS_KEY, accessToken).then(() => webSet(REFRESH_KEY, refreshToken));
    await SecureStore.setItemAsync(ACCESS_KEY, accessToken);
    await SecureStore.setItemAsync(REFRESH_KEY, refreshToken);
  },
  async clear() {
    if (isWeb) return webDel(ACCESS_KEY).then(() => webDel(REFRESH_KEY));
    await SecureStore.deleteItemAsync(ACCESS_KEY);
    await SecureStore.deleteItemAsync(REFRESH_KEY);
  },
};

export const api = axios.create({ baseURL: `${BASE_URL}/v1`, timeout: 15000 });

api.interceptors.request.use(async (config) => {
  const token = await tokenStore.access;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** Single-flight refresh: concurrent 401s share one refresh call, then retry. */
let refreshing: Promise<string | null> | null = null;

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    // Offline: writes (POST/PATCH) that died without a response are queued for
    // replay. Every mutation carries an idempotencyKey, so replays never double-post.
    if (!error.response && original && (original.method === 'post' || original.method === 'patch') && !original.url?.includes('/auth/')) {
      void enqueueOffline({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        url: original.url ?? '',
        method: original.method,
        data: original.data,
      });
    }

    if (error.response?.status === 401 && !original._retry && !original.url?.includes('/auth/')) {
      original._retry = true;
      refreshing ??= (async () => {
        const refreshToken = await tokenStore.refresh;
        if (!refreshToken) return null;
        try {
          const { data } = await axios.post(`${BASE_URL}/v1/auth/refresh`, { refreshToken });
          await tokenStore.set(data.accessToken, data.refreshToken);
          return data.accessToken as string;
        } catch {
          await tokenStore.clear();
          return null;
        } finally {
          refreshing = null;
        }
      })();
      const newToken = await refreshing;
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      }
    }
    return Promise.reject(error);
  },
);

/** Active workspace id, persisted with AsyncStorage in the store; set on the header by callers. */
let workspaceId: string | null = null;
export const setActiveWorkspace = (id: string | null) => { workspaceId = id; };
export const activeWorkspacePath = (path: string) => {
  if (!workspaceId) throw new Error('No active workspace');
  return `/workspaces/${workspaceId}${path}`;
};

// ---------- Offline mutation queue ----------
// Writes that fail with NO response (device offline / server unreachable) are
// persisted and replayed in order when connectivity returns. Safe by design:
// every queued mutation already carries a client-generated idempotencyKey,
// and the server dedupes on (workspace, key).

export type QueuedRequest = { id: string; url: string; method: string; data?: unknown };
const QUEUE_KEY = 'paisalog.offlineQueue';
let queueCache: QueuedRequest[] | null = null;
let flushing = false;

async function loadQueue(): Promise<QueuedRequest[]> {
  if (queueCache) return queueCache;
  try {
    queueCache = JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) ?? '[]') as QueuedRequest[];
  } catch {
    queueCache = [];
  }
  return queueCache;
}

async function saveQueue(q: QueuedRequest[]) {
  queueCache = q;
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(q));
}

async function enqueueOffline(req: QueuedRequest) {
  let data: unknown = req.data;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { /* keep raw */ }
  }
  const q = await loadQueue();
  q.push({ ...req, data });
  await saveQueue(q);
}

export async function pendingSyncCount(): Promise<number> {
  return (await loadQueue()).length;
}

/** Replay queued writes in FIFO order; returns how many succeeded. */
export async function flushOfflineQueue(): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let done = 0;
  try {
    let q = await loadQueue();
    while (q.length) {
      const [head, ...rest] = q;
      try {
        await api.request({ url: head.url, method: head.method as 'post' | 'patch', data: head.data });
        await saveQueue(rest);
        done += 1;
        q = rest;
      } catch (e) {
        const status = (e as AxiosError).response?.status;
        if (status && status >= 400 && status < 500) {
          await saveQueue(rest); // permanently invalid (validation/auth) — drop it
          q = rest;
        } else {
          break; // still offline or 5xx — try again next time
        }
      }
    }
  } finally {
    flushing = false;
  }
  return done;
}

// RN fires 'online' on the global when connectivity returns.
(globalThis as { addEventListener?: (t: 'online', cb: () => void) => void }).addEventListener?.('online', () => {
  void flushOfflineQueue();
});
