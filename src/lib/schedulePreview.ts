import type { RecurrenceRule } from '../types';
import { countThrough, dueAfter, dueOnOrAfter, isCalendarDay } from './recurrence';
import { toDateKey } from './dates';

export type ScheduleDraft = {
  frequency: RecurrenceRule['frequency'] | '';
  startDate: string;
  endDate: string;
};

export const frequencies = { daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly', monthly: 'Monthly' };

export function schedulePreview(draft: ScheduleDraft, editing = false, used?: Set<string>) {
  const { frequency, startDate, endDate } = draft;
  const today = toDateKey();
  const dates: string[] = [];
  const invalid = (error: string) => ({ error, dates, rule: undefined, count: 0 });
  if (!frequency) return invalid('');
  if (!isCalendarDay(startDate)) return invalid('Choose a start date.');
  if (endDate && (!isCalendarDay(endDate) || endDate < startDate)) return invalid('End date must be on or after the start date.');
  const rule: RecurrenceRule = { frequency, startDate, ...(endDate && { endDate }) };
  let date = dueOnOrAfter(rule, editing ? today : startDate);
  while (date && dates.length < 3) {
    if (!used?.has(date)) dates.push(date);
    date = dueAfter(rule, date);
  }
  if (!dates.length) return invalid('No dates fall within this schedule. Adjust the dates or repeat option.');
  return { error: '', dates, rule, count: editing ? 0 : countThrough(rule, today) };
}

export function confirmBackfill(preview: ReturnType<typeof schedulePreview>, converting = false) {
  const added = preview.count - Number(converting);
  return !preview.rule || added < 1 || preview.dates[0] >= toDateKey() ||
    window.confirm(`This schedule will add ${added} task${added === 1 ? '' : 's'} through today, including missed dates. Continue?`);
}
