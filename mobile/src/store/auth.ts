import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { api, tokenStore, setActiveWorkspace } from '../api/client';

type Workspace = { id: string; name: string; currency: string; role: { id: string; name: string } };
type User = { id: string; email: string; name: string };

type AuthState = {
  user: User | null;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  loading: boolean;
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (input: { name: string; email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  switchWorkspace: (id: string) => Promise<void>;
  can: (permission: string) => boolean;
};

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  workspaces: [],
  activeWorkspaceId: null,
  loading: true,

  /** Restore session on app start; fetch workspaces and pick the first one. */
  bootstrap: async () => {
    try {
      const access = await tokenStore.access;
      if (!access) return;
      const { data } = await api.get('/workspaces');
      const workspaces = data as Workspace[];
      const saved = await AsyncStorage.getItem('paisalog.activeWorkspace');
      const active = workspaces.find((w) => w.id === saved)?.id ?? workspaces[0]?.id ?? null;
      setActiveWorkspace(active);
      set({ workspaces, activeWorkspaceId: active, user: { id: '', email: '', name: '' } });
      const me = await api.get('/auth/me');
      set({ user: me.data });
    } catch {
      await tokenStore.clear();
    } finally {
      set({ loading: false });
    }
  },

  login: async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    await tokenStore.set(data.accessToken, data.refreshToken);
    const ws = (await api.get('/workspaces')).data as Workspace[];
    const active = ws[0]?.id ?? null;
    setActiveWorkspace(active);
    set({ user: data.user, workspaces: ws, activeWorkspaceId: active, loading: false });
  },

  register: async (input) => {
    const { data } = await api.post('/auth/register', input);
    await tokenStore.set(data.accessToken, data.refreshToken);
    const ws = (await api.get('/workspaces')).data as Workspace[];
    const active = data.workspaceId ?? ws[0]?.id ?? null;
    setActiveWorkspace(active);
    set({ user: data.user, workspaces: ws, activeWorkspaceId: active, loading: false });
  },

  logout: async () => {
    const refreshToken = await tokenStore.refresh;
    try { if (refreshToken) await api.post('/auth/logout', { refreshToken }); } catch { /* best effort */ }
    await tokenStore.clear();
    setActiveWorkspace(null);
    set({ user: null, workspaces: [], activeWorkspaceId: null });
  },

  switchWorkspace: async (id) => {
    setActiveWorkspace(id);
    await AsyncStorage.setItem('paisalog.activeWorkspace', id);
    set({ activeWorkspaceId: id });
  },

  /** Client-side permission check for UX only — the server is the real gate. */
  can: (permission) => {
    const ws = get().workspaces.find((w) => w.id === get().activeWorkspaceId);
    return ws?.role.name === 'Admin' || true; // granular perms land with /workspaces/:id/me (Phase 2)
  },
}));
