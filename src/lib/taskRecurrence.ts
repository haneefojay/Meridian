import type { AppState, RecurrenceRule, RecurrenceSeries, Task, TaskSchedule } from '../types';
import { toDateKey } from './dates';
import { dueAfter, occurrenceFor } from './recurrence';
import { createSeries, reviseSeries, setSeriesStatus, skipScheduledDate } from './recurrenceActions';

export type TaskSeries = Extract<RecurrenceSeries, { kind: 'task' }>;
export type TaskTemplate = TaskSchedule['template'];

export function taskTemplate(task: Task): TaskTemplate {
  const { title, notes, priority, tag, estimateMin, starred, subtasks } = task;
  return { title, notes, priority, tag, estimateMin, starred, subtasks: subtasks.map(s => s.title) };
}

// The store reconciles after this edit. A converted task already represents
// the first occurrence, including its progress, focus sessions and identity.
export function startTaskSeries(state: AppState, id: string, rule: RecurrenceRule, template: TaskTemplate,
  now: number, existingId?: string): AppState {
  if (state.recurrenceSeries.some(s => s.id === id)) return state;
  const series = createSeries(id, rule, { kind: 'task', template }, now);
  const first = series.nextDueDate;
  if (!first) return state;
  let tasks = state.tasks;
  if (existingId) {
    const task = tasks.find(t => t.id === existingId);
    if (!task || task.occurrence || task.status === 'done') return state;
    tasks = tasks.map(t => t === task ? { ...task, occurrence: occurrenceFor(id, first), dueDate: first } : t);
    series.nextDueDate = dueAfter(rule, first);
  }
  return { ...state, tasks, recurrenceSeries: [series, ...state.recurrenceSeries] };
}

// Scheduled identity is independent of the editable due date. A skipped
// upcoming date can still be at the cursor until the next catch-up.
export function taskScheduleDates(state: AppState) {
  const used = new Map<string, Set<string>>();
  function add(ref: Task['occurrence']) {
    if (!ref) return;
    const days = used.get(ref.seriesId) ?? new Set<string>();
    days.add(ref.occurrenceDate);
    used.set(ref.seriesId, days);
  }
  for (const t of state.tasks) add(t.occurrence);
  for (const t of state.archivedTasks) add(t.occurrence);
  state.recurrenceExclusions.forEach(add);
  return used;
}

export function nextTaskDate(series: TaskSeries, used?: Set<string>) {
  let day = series.nextDueDate;
  while (day && used?.has(day)) day = dueAfter(series.rule, day);
  return day;
}

export type ScheduleChange =
  | { type: 'active' | 'paused' | 'ended' }
  | { type: 'skip'; date: string }
  | { type: 'edit'; rule: RecurrenceRule; template: TaskTemplate; includeTaskId?: string };

export function changeTaskSeries(state: AppState, id: string, change: ScheduleChange, now: number): AppState {
  const series = state.recurrenceSeries.find(s => s.id === id);
  if (!series || series.kind !== 'task' || series.status === 'ended') return state;
  if (change.type === 'skip') return skipScheduledDate(state, id, change.date);
  const today = toDateKey(new Date(now));
  if (series.status === 'active' && series.nextDueDate && series.nextDueDate < today) {
    throw new Error('Wait for missed tasks to finish loading, then try again.');
  }
  let tasks = state.tasks;
  let next: RecurrenceSeries;
  if (change.type === 'edit') {
    const { rule, template, includeTaskId } = change;
    next = reviseSeries(series, rule, { kind: 'task', template }, now);
    if (includeTaskId) {
      // This scope starts from the inspector's copy. Keep the live checklist,
      // due date, time logged and status. Other existing tasks are snapshots.
      const task = tasks.find(t => t.id === includeTaskId);
      if (!task || task.occurrence?.seriesId !== id || task.status === 'done') return state;
      tasks = tasks.map(t => t === task ? { ...t, ...template, subtasks: t.subtasks } : t);
    }
  } else {
    next = setSeriesStatus(series, change.type, now);
  }
  return { ...state, tasks, recurrenceSeries: state.recurrenceSeries.map(s => s === series ? next : s) };
}
