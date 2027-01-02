import type { AppState, Occurrence, RecurrenceRule, RecurrenceSeries } from '../types';

// YYYY-MM-DD always denotes the user's local calendar day. UTC setters here
// operate on calendar fields only, so DST cannot move a date or skip a day.
export function isCalendarDay(day: string, date = new Date(day + 'T00:00:00Z')) {
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

function calendarDate(day: string) {
  const date = new Date(day + 'T00:00:00Z');
  if (!isCalendarDay(day, date)) throw new Error('Invalid recurrence date.');
  return date;
}

function dayKey(date: Date) {
  return date.getUTCFullYear() > 9999 ? null : date.toISOString().slice(0, 10);
}

export function dueOnOrAfter(rule: RecurrenceRule, from: string): string | null {
  const anchor = calendarDate(rule.startDate);
  const date = calendarDate(from);
  if (rule.endDate !== undefined && calendarDate(rule.endDate) < anchor) {
    throw new Error('Recurrence ends before its start.');
  }
  if (date < anchor) date.setTime(anchor.getTime());
  switch (rule.frequency) {
    case 'daily':
      break;
    case 'weekdays':
      if (date.getUTCDay() === 6) date.setUTCDate(date.getUTCDate() + 2);
      else if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
      break;
    case 'weekly':
      date.setUTCDate(date.getUTCDate() + (anchor.getUTCDay() - date.getUTCDay() + 7) % 7);
      break;
    case 'monthly': {
      // Clamp each month independently. Jan 31 → Feb 28/29 → Mar 31.
      const month = date.getUTCMonth() + (date.getUTCDate() > anchor.getUTCDate() ? 1 : 0);
      date.setUTCMonth(month + 1, 0); // Last day of the target month.
      date.setUTCDate(Math.min(anchor.getUTCDate(), date.getUTCDate()));
      break;
    }
    default:
      throw new Error('Unknown recurrence frequency.');
  }
  const key = dayKey(date);
  return key && rule.endDate && key > rule.endDate ? null : key;
}

export function dueAfter(rule: RecurrenceRule, day: string) {
  const date = calendarDate(day);
  date.setUTCDate(date.getUTCDate() + 1);
  const from = dayKey(date);
  return from && dueOnOrAfter(rule, from);
}

export function occurrenceFor(seriesId: string, occurrenceDate: string): Occurrence {
  return { seriesId, occurrenceDate, occurrenceKey: seriesId + ':' + occurrenceDate };
}

export function isDue(series: RecurrenceSeries, today: string) {
  return series.status === 'active' && series.nextDueDate !== null && series.nextDueDate <= today;
}

// Always index by the original date, even if a task was rescheduled or a
// payment was posted in a different month.
export function usedDates(state: AppState, kind: 'tasks' | 'payments') {
  const used = new Map<string, Set<string>>();
  function add(ref?: Occurrence) {
    if (!ref) return;
    const days = used.get(ref.seriesId) ?? new Set<string>();
    days.add(ref.occurrenceDate);
    used.set(ref.seriesId, days);
  }
  const collections = kind === 'tasks' ? [state.tasks, state.archivedTasks] : [state.transactions, state.pendingBills];
  for (const rows of collections) for (const row of rows) add(row.occurrence);
  state.recurrenceExclusions.forEach(add);
  return used;
}

export function nextAvailableDate(series: RecurrenceSeries, used?: Set<string>, from?: string) {
  let day = series.nextDueDate;
  if (day && from && day < from) day = dueOnOrAfter(series.rule, from);
  while (day && used?.has(day)) day = dueAfter(series.rule, day);
  return day;
}

// Count a backdated schedule without expanding years of entries in the form.
export function countThrough(rule: RecurrenceRule, through: string) {
  const first = dueOnOrAfter(rule, rule.startDate);
  const end = rule.endDate && rule.endDate < through ? rule.endDate : through;
  if (!first || first > end) return 0;
  const start = calendarDate(first);
  const last = calendarDate(end);
  const days = (last.getTime() - start.getTime()) / 86400000 + 1;
  switch (rule.frequency) {
    case 'daily': return days;
    case 'weekly': return Math.ceil(days / 7);
    case 'weekdays': {
      let count = Math.floor(days / 7) * 5;
      for (let i = 0; i < days % 7; i++) {
        const weekday = (start.getUTCDay() + i) % 7;
        if (weekday !== 0 && weekday !== 6) count++;
      }
      return count;
    }
    case 'monthly': {
      const months = (last.getUTCFullYear() - start.getUTCFullYear()) * 12 + last.getUTCMonth() - start.getUTCMonth();
      const final = dueOnOrAfter(rule, end.slice(0, 8) + '01');
      return months + (final && final <= end ? 1 : 0);
    }
  }
}
