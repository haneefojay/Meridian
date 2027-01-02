import type { CurrencyCode } from '../types';

export const CURRENCIES: Record<CurrencyCode, { symbol: string; label: string; decimals: number }> = {
  NGN: { symbol: '₦', label: 'Nigerian Naira (₦)', decimals: 0 },
  USD: { symbol: '$', label: 'US Dollar ($)', decimals: 2 },
  EUR: { symbol: '€', label: 'Euro (€)', decimals: 2 },
  GBP: { symbol: '£', label: 'British Pound (£)', decimals: 2 },
  GHS: { symbol: '₵', label: 'Ghanaian Cedi (₵)', decimals: 2 },
  KES: { symbol: 'KSh ', label: 'Kenyan Shilling (KSh)', decimals: 0 },
  INR: { symbol: '₹', label: 'Indian Rupee (₹)', decimals: 0 },
};

export const EXPENSE_CATEGORIES = [
  { id: 'Food', colorVar: '--chart-1' },
  { id: 'Transport', colorVar: '--chart-2' },
  { id: 'Housing', colorVar: '--chart-3' },
  { id: 'Utilities', colorVar: '--chart-4' },
  { id: 'Health', colorVar: '--chart-5' },
  { id: 'Leisure', colorVar: '--chart-6' },
  { id: 'Learning', colorVar: '--info' },
  { id: 'Other', colorVar: '--fg-muted' },
];

export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Business', 'Investment', 'Gift', 'Refund', 'Other'];

export const LIFE_AREAS = ['Career', 'Health', 'Finance', 'Learning', 'Creativity', 'Relationships'];

export const MOOD_LEVELS = [
  { value: 1, label: 'Drained' },
  { value: 2, label: 'Low' },
  { value: 3, label: 'Steady' },
  { value: 4, label: 'Good' },
  { value: 5, label: 'Sharp' },
];

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function toDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return toDateKey(new Date(y, m - 1, d + delta));
}

export function toMonthKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  return toMonthKey(new Date(y, m - 1 + delta, 1));
}

export function formatMonthLabel(monthKey: string, short = false): string {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(
    undefined,
    short ? { month: 'short' } : { month: 'long', year: 'numeric' }
  );
}

export function formatShortDate(dateKey: string): string {
  if (!dateKey) return '';
  const today = toDateKey();
  if (dateKey === today) return 'Today';
  if (dateKey === addDays(today, 1)) return 'Tomorrow';
  if (dateKey === addDays(today, -1)) return 'Yesterday';
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDayShort(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2);
}

export function formatMoney(amount: number, currency: CurrencyCode, signed = false): string {
  const cfg = CURRENCIES[currency] || CURRENCIES.NGN;
  const abs = Math.abs(Number(amount) || 0);
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: Number.isInteger(abs) ? cfg.decimals : 2,
    maximumFractionDigits: 20,
  });
  if (amount < 0) return `-${cfg.symbol}${formatted}`;
  if (signed && amount > 0) return `+${cfg.symbol}${formatted}`;
  return `${cfg.symbol}${formatted}`;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    return `${String(hrs).padStart(2, '0')}:${String(remM).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function timeGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function isCurrencyUnit(unit: string): boolean {
  return ['₦', '$', '€', '£', '₵', '₹'].includes(unit);
}

export function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
