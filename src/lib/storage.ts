import type { AppState, ThemePref } from '../types';
import { parseBackup } from './migrations';

const THEME_KEY = 'meridian_theme';

export function applyTheme(pref: ThemePref): void {
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {
    // ignore
  }
  const isDark =
    pref === 'dark' ||
    (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  window.dispatchEvent(new CustomEvent('meridian:themechange'));
}

export function createSyncCode(state: AppState): string {
  const json = JSON.stringify(state);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `MRD1:${btoa(binary)}`;
}

export function parseSyncCode(code: string): AppState {
  const trimmed = code.trim();
  const payload = trimmed.startsWith('MRD1:') ? trimmed.slice(5) : trimmed;
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return parseBackup(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}
