/**
 * Theme preference: follow the system or force light/dark. Persisted; loaded
 * once at launch (see app/_layout.tsx) and switchable live from Profile.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type ThemePref = 'system' | 'light' | 'dark';

const KEY = 'paisalog.themePref';

type State = {
  pref: ThemePref;
  setPref: (p: ThemePref) => void;
};

export const useThemePref = create<State>((set) => ({
  pref: 'system',
  setPref: (pref) => {
    set({ pref });
    AsyncStorage.setItem(KEY, pref).catch(() => { /* preview mode */ });
  },
}));

/** Read the stored preference once at app start. Never throws. */
export async function loadThemePref(): Promise<void> {
  try {
    const v = await AsyncStorage.getItem(KEY);
    if (v === 'system' || v === 'light' || v === 'dark') useThemePref.setState({ pref: v });
  } catch {
    /* stay on system */
  }
}
