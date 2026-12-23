/**
 * PaisaLog design tokens — the single source of truth for the black/monochrome theme.
 * Re-skin = edit this file only. Light + dark variants, one module.
 */
import { useColorScheme } from 'react-native';
import { useThemePref } from './themePref';

export type Theme = {
  dark: boolean;
  radius: number;
  radiusSm: number;
  gap: number;
  font: string;
  bg: string;
  card: string;
  text: string;
  muted: string;
  line: string;
  chip: string;
  primary: string;
  onPrimary: string;
  accentText: string;
  heroFrom: string;
  heroTo: string;
  income: string;
  expense: string;
  warning: string;
  success: string;
  danger: string;
  barTrack: string;
  shadow: string;
};

const base = {
  radius: 18,
  radiusSm: 12,
  gap: 16,
  font: 'System',
};

export const light: Theme = {
  ...base,
  dark: false,
  bg: '#F5F5F5',
  card: '#FFFFFF',
  text: '#111111',
  muted: '#666666',
  line: '#E5E5E5',
  chip: '#EDEDED',
  primary: '#000000',
  onPrimary: '#FFFFFF',
  accentText: '#000000',
  heroFrom: '#000000',
  heroTo: '#262626',
  income: '#166534',
  expense: '#B91C1C',
  warning: '#B45309',
  success: '#15803D',
  danger: '#DC2626',
  barTrack: '#E5E5E5',
  shadow: 'rgba(0,0,0,0.08)',
};

export const dark: Theme = {
  ...base,
  dark: true,
  bg: '#0A0A0A',
  card: '#161616',
  text: '#F2F2F2',
  muted: '#A3A3A3',
  line: '#2A2A2A',
  chip: '#1F1F1F',
  primary: '#FFFFFF',
  onPrimary: '#000000',
  accentText: '#FFFFFF',
  heroFrom: '#000000',
  heroTo: '#1F1F1F',
  income: '#4ADE80',
  expense: '#F87171',
  warning: '#FBBF24',
  success: '#4ADE80',
  danger: '#F87171',
  barTrack: '#262626',
  shadow: 'rgba(0,0,0,0.5)',
};

export function useTheme(): Theme {
  const pref = useThemePref((s) => s.pref);
  const scheme = useColorScheme();
  const isDark = pref === 'system' ? scheme === 'dark' : pref === 'dark';
  return isDark ? dark : light;
}

/** Format paise (integer minor units, stringified BigInt from the API) as ₹ Indian format. */
export function formatMoney(paise: string | bigint, currency = '₹'): string {
  const n = typeof paise === 'bigint' ? paise : BigInt(paise);
  const sign = n < 0n ? '-' : '';
  const abs = n < 0n ? -n : n;
  const units = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  // Indian grouping: last 3, then pairs (1,65,000)
  const s = units.toString();
  let out = s;
  if (s.length > 3) {
    const last3 = s.slice(-3);
    let rest = s.slice(0, -3);
    const parts: string[] = [];
    while (rest.length > 2) {
      parts.unshift(rest.slice(-2));
      rest = rest.slice(0, -2);
    }
    if (rest) parts.unshift(rest);
    out = `${parts.join(',')},${last3}`;
  }
  const amount = frac === '00' ? out : `${out}.${frac}`;
  return `${sign}${currency}${amount}`;
}
