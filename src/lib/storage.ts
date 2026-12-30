import type { AppState, ThemePref } from '../types';
import { createSeedState } from './seed';

const STORAGE_KEY = 'meridian_pwa_state_v1';
const THEME_KEY = 'meridian_theme';

export function loadAppState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppState>;
      const seed = createSeedState();
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.tasks)) {
        return {
          ...seed,
          ...parsed,
          settings: { ...seed.settings, ...(parsed.settings || {}) },
        };
      }
    }
  } catch {
    // Fall back to fresh seed data
  }
  const initial = createSeedState();
  saveAppState(initial);
  return initial;
}

export function saveAppState(next: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    localStorage.setItem(THEME_KEY, next.settings.theme);
  } catch {
    // Storage quota or private mode fallback
  }
}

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
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json) as Partial<AppState>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.tasks)) {
    throw new Error('Invalid Meridian sync code');
  }
  const seed = createSeedState();
  return {
    ...seed,
    ...parsed,
    settings: { ...seed.settings, ...(parsed.settings || {}) },
  };
}
