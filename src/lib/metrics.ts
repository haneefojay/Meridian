import Decimal from 'decimal.js';
import type { AppState, Habit, TaskPriority } from '../types';
import { addDays, toDateKey } from './dates';

export function computeStreak(habit: Habit): number {
  const today = toDateKey();
  let streak = 0;
  let cursor = habit.history[today] ? today : addDays(today, -1);
  while (habit.history[cursor]) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function computeBestStreak(habit: Habit): number {
  const keys = Object.keys(habit.history).filter((k) => habit.history[k]).sort();
  let best = 0;
  let cur = 0;
  let prev: string | null = null;
  for (const k of keys) {
    cur = prev && addDays(prev, 1) === k ? cur + 1 : 1;
    if (cur > best) best = cur;
    prev = k;
  }
  return best;
}

export function compute30DayRate(habit: Habit): number {
  const today = toDateKey();
  let done = 0;
  for (let i = 0; i < 30; i++) {
    if (habit.history[addDays(today, -i)]) done++;
  }
  return Math.round((done / 30) * 100);
}

export function getFocusMinutes(state: AppState, dateKey: string): number {
  return state.focusSessions
    .filter((s) => s.date === dateKey)
    .reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
}

export function getMonthFinance(state: AppState, monthKey: string) {
  const txs = state.transactions.filter((t) => t.date && t.date.startsWith(monthKey));
  let incoming = new Decimal(0);
  let outgoing = new Decimal(0);
  const categories = new Map<string, Decimal>();
  for (const t of txs) {
    if (t.type === 'income') incoming = incoming.plus(t.amount);
    else {
      outgoing = outgoing.plus(t.amount);
      categories.set(t.category, (categories.get(t.category) ?? new Decimal(0)).plus(t.amount));
    }
  }
  const byCategory: Record<string, number> = Object.fromEntries(
    Array.from(categories, ([key, amount]) => [key, amount.toNumber()])
  );
  const income = incoming.toNumber();
  const expense = outgoing.toNumber();
  const net = incoming.minus(outgoing).toNumber();
  const savingsRate = income > 0 ? Math.round((net / income) * 100) : 0;
  return { income, expense, net, savingsRate, byCategory, count: txs.length };
}

export function parseQuickTaskInput(raw: string): {
  title: string;
  tag: string;
  priority: TaskPriority;
  dueDate: string;
  hasCustomTag: boolean;
  hasCustomPriority: boolean;
  hasCustomDue: boolean;
} {
  let title = raw.trim();
  let tag = 'Personal';
  let priority: TaskPriority = 'medium';
  let dueDate = toDateKey();
  let hasCustomTag = false;
  let hasCustomPriority = false;
  let hasCustomDue = false;

  const tagMatch = title.match(/#([a-zA-Z0-9_-]+)/);
  if (tagMatch) {
    tag = tagMatch[1].charAt(0).toUpperCase() + tagMatch[1].slice(1);
    title = title.replace(tagMatch[0], '').trim();
    hasCustomTag = true;
  }

  if (/!high\b/i.test(title)) {
    priority = 'high';
    title = title.replace(/!high\b/i, '').trim();
    hasCustomPriority = true;
  } else if (/!low\b/i.test(title)) {
    priority = 'low';
    title = title.replace(/!low\b/i, '').trim();
    hasCustomPriority = true;
  } else if (/!med(ium)?\b/i.test(title)) {
    priority = 'medium';
    title = title.replace(/!med(ium)?\b/i, '').trim();
    hasCustomPriority = true;
  }

  if (/\b@?tomorrow\b/i.test(title)) {
    dueDate = addDays(toDateKey(), 1);
    title = title.replace(/\b@?tomorrow\b/i, '').trim();
    hasCustomDue = true;
  } else if (/\b@?today\b/i.test(title)) {
    dueDate = toDateKey();
    title = title.replace(/\b@?today\b/i, '').trim();
    hasCustomDue = true;
  }

  return {
    title: title.replace(/\s+/g, ' ').trim() || raw.trim(),
    tag,
    priority,
    dueDate,
    hasCustomTag,
    hasCustomPriority,
    hasCustomDue,
  };
}
