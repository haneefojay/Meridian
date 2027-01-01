import { z } from 'zod';
import type { AppState } from '../types';
import { DEFAULT_SETTINGS } from './seed';

const text = z.string();
const id = text.regex(/\S/).refine(value => value !== '__proto__');
const date = z.iso.date();
const optionalDate = z.union([date, z.literal('')]);
const timestamp = z.int().min(0).max(8640000000000000);
const positive = z.number().positive();
const previousSettings = z.strictObject({
  name: text, currency: z.enum(['NGN', 'USD', 'EUR', 'GBP', 'GHS', 'KES', 'INR']),
  dailyFocusGoal: positive, focusMinutes: positive, shortBreakMinutes: positive,
  longBreakMinutes: positive, soundEnabled: z.boolean(), theme: z.enum(['system', 'light', 'dark']),
});

const settings = previousSettings.extend({
  pomodoroEnabled: z.boolean(), autoStartBreaks: z.boolean(), autoStartFocus: z.boolean(),
  keepScreenAwake: z.boolean(), timerNotifications: z.boolean(),
});

function collection<T extends z.ZodType<{ id: string }>>(schema: T) {
  return z.array(schema).refine(rows => new Set(rows.map(row => row.id)).size === rows.length,
    'Duplicate record ID');
}

const checklist = collection(z.strictObject({ id, title: text, done: z.boolean() }));
const task = z.strictObject({
  id, title: text, notes: text, status: z.enum(['todo', 'in_progress', 'done']),
  priority: z.enum(['high', 'medium', 'low']), dueDate: optionalDate, tag: text,
  estimateMin: z.number().nonnegative(), focusedMin: z.number().nonnegative(),
  starred: z.boolean(), subtasks: checklist, createdAt: timestamp, completedAt: timestamp.nullish(),
});

const collections = {
  tasks: collection(task),
  habits: collection(z.strictObject({
    id, name: text, category: text, timeOfDay: text, targetPerWeek: z.int().min(1).max(7),
    history: z.record(date, z.boolean()),
  })),
  focusSessions: collection(z.strictObject({
    id, date, minutes: positive, label: text, taskId: id.nullable(), completedAt: text.optional(), completedAtMs: timestamp.optional(),
  })),
  notes: collection(z.strictObject({
    id, title: text, tag: text, pinned: z.boolean(), content: text, createdAt: timestamp, updatedAt: timestamp,
  })),
  transactions: collection(z.strictObject({
    id, type: z.enum(['income', 'expense']), amount: positive, category: text, description: text, date,
  })),
  budgets: z.record(text.refine(key => !Object.hasOwn(Object.prototype, key)), z.number().nonnegative()),
  goals: collection(z.strictObject({
    id, title: text, area: text, targetDate: optionalDate, current: z.number(),
    target: positive, unit: text, milestones: checklist,
  })),
  checkins: z.record(date, z.strictObject({ mood: z.int().min(0).max(5), intention: text })),
};

// Only v1 may omit older settings or collections. Never seed missing user data.
export const legacySchema = z.strictObject({
  version: z.literal(1),
  settings: settings.partial().transform(values => ({ ...DEFAULT_SETTINGS, ...values })),
  tasks: collections.tasks,
  habits: collections.habits.default([]), focusSessions: collections.focusSessions.default([]),
  notes: collections.notes.default([]), transactions: collections.transactions.default([]),
  budgets: collections.budgets.default({}), goals: collections.goals.default([]),
  checkins: collections.checkins.default({}),
});

export const workspaceSchema = z.strictObject({
  version: z.literal(4), initialized: z.literal(true), settings, ...collections,
  archivedTasks: collection(task.extend({ status: z.literal('done') })),
}).refine(state => {
  const active = new Set(state.tasks.map(t => t.id));
  return state.archivedTasks.every(t => !active.has(t.id));
}, 'An archived task cannot also be active');

export function validateWorkspace(input: unknown): AppState {
  const result = workspaceSchema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`Invalid workspace at ${issue.path.join('.') || 'root'}: ${issue.message}`);
  }
  return result.data;
}

// Runtime lives outside the portable workspace. Restoring a backup never starts a timer.
export const timerSchema = z.strictObject({
  completedFocus: z.int().min(0).max(4),
  mode: z.enum(['focus', 'short', 'long', 'stopwatch']),
  durationMs: timestamp, elapsedMs: timestamp, startedAtMs: timestamp.nullable(),
  runId: id.nullable(), taskId: id.nullable(), label: text,
}).refine(t => {
  if (t.completedFocus === 4 && t.mode !== 'long') return false;
  if (!t.runId && (t.elapsedMs !== 0 || t.startedAtMs !== null)) return false;
  if (t.mode === 'stopwatch') return t.durationMs === 0;
  return t.durationMs > t.elapsedMs && (t.startedAtMs ?? 0) + t.durationMs - t.elapsedMs <= 8640000000000000;
});
