import type { Occurrence, RecurrenceRule, RecurrenceSeries } from '../types';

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
