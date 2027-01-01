import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RecurrenceRule } from '../src/types';
import { archiveCompletedTasks, updateTask } from '../src/lib/actions';
import { countThrough, dueAfter, dueOnOrAfter } from '../src/lib/recurrence';
import { createSeries, reconcileRecurrences } from '../src/lib/recurrenceActions';
import { schedulePreview } from '../src/lib/schedulePreview';
import { createBlankState, createSeedState } from '../src/lib/seed';
import { createSyncCode, parseSyncCode } from '../src/lib/storage';
import {
  changeTaskSeries, nextTaskDate, startTaskSeries, taskScheduleDates, taskTemplate,
} from '../src/lib/taskRecurrence';
import { billSource, taskSource } from './fixtures';

const at = (day: string) => new Date(day + 'T12:00:00').getTime();
const rule: RecurrenceRule = { frequency: 'daily', startDate: '2024-02-28' };
const now = at(rule.startDate);
const template = taskSource.template;
const start = () => startTaskSeries(createBlankState(), 'a', rule, template, now);
const roundTrip = (state: ReturnType<typeof start>) => parseSyncCode(createSyncCode(state));
afterEach(() => vi.useRealTimers());

describe('task schedule preview', () => {
  it.each(['daily', 'weekdays', 'weekly', 'monthly'] as const)('counts %s dates exactly as the engine does', frequency => {
    for (const startDate of ['2023-12-31', '2024-01-30', '2024-02-29', '2024-03-03']) {
      const schedule = { frequency, startDate, endDate: '2024-04-29' };
      for (const through of ['2023-12-30', '2024-01-31', '2024-02-28', '2024-02-29', '2024-03-31', '2024-05-16']) {
        let expected = 0;
        let day = dueOnOrAfter(schedule, startDate);
        while (day && day <= through) {
          expected++;
          day = dueAfter(schedule, day);
        }
        expect(countThrough(schedule, through)).toBe(expected);
      }
    }
  });

  it('uses local dates, skips used dates and rejects schedules with no valid days', () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const draft = { ...rule, endDate: '' };
    expect(schedulePreview(draft, true, new Set(['2024-02-28', '2024-02-29'])).dates)
      .toEqual(['2024-03-01', '2024-03-02', '2024-03-03']);
    expect(schedulePreview({ ...draft, startDate: '' }).error).toBeTruthy();
    expect(schedulePreview({ ...draft, endDate: '2024-01-30' }).error).toBeTruthy();
    expect(schedulePreview({ frequency: 'weekdays', startDate: '2024-03-02', endDate: '2024-03-03' }).error).toBeTruthy();
  });
});

describe('task series actions', () => {
  it('converts an existing task once, retaining IDs, checklist progress, focus credit and status', () => {
    const first = { ...createSeedState().tasks[0], focusedMin: 45, status: 'in_progress' as const };
    const state = { ...createBlankState(), tasks: [first] };
    const source = taskTemplate(first);
    const created = startTaskSeries(state, 'a', rule, source, now, first.id);
    expect(startTaskSeries(created, 'b', rule, source, now, first.id)).toBe(created);
    expect(reconcileRecurrences(created, now)).toBe(created);
    expect(created.tasks[0]).toMatchObject({ ...first, dueDate: rule.startDate });
    const next = reconcileRecurrences(roundTrip(created), at('2024-03-01'));
    expect(next.tasks).toHaveLength(3);
    expect(next.tasks[0]).toMatchObject({ focusedMin: 0, status: 'todo' });
    expect(next.tasks[0].subtasks.map(s => s.title)).toEqual(source.subtasks);
    expect(next.tasks[0].subtasks.every(s => !s.done)).toBe(true);
    expect(next.tasks[2]).toEqual(created.tasks[0]);
  });

  it('leaves a future schedule empty and aligns a weekend conversion to the first weekday', () => {
    const schedule = { frequency: 'weekdays' as const, startDate: '2024-03-02' };
    const future = startTaskSeries(createBlankState(), 'a', schedule, template, now);
    expect(reconcileRecurrences(future, now).tasks).toHaveLength(0);
    const state = createSeedState();
    const task = state.tasks[0];
    const converted = startTaskSeries(state, 'b', schedule, taskTemplate(task), now, task.id);
    expect(converted.tasks[0].dueDate).toBe('2024-03-04');
    expect(reconcileRecurrences(roundTrip(converted), at('2024-03-04')).tasks).toHaveLength(state.tasks.length);
  });

  it('isolates single edits and updates one open task plus future tasks without rewriting other history', () => {
    const today = at('2024-03-01');
    const generated = reconcileRecurrences(start(), today);
    const [current, overdue, completed] = generated.tasks;
    const archived = archiveCompletedTasks(updateTask(generated, completed.id, { status: 'done' }));
    const local = updateTask(archived, current.id, { title: 'Single', dueDate: '2024-03-18', focusedMin: 14 });
    expect(local.recurrenceSeries[0].template).toEqual(template);
    const edit = { type: 'edit' as const, rule, template: { ...template, title: 'New' } };
    expect(changeTaskSeries(local, 'a', { ...edit, includeTaskId: completed.id }, today)).toBe(local);
    const updated = changeTaskSeries(local, 'a', { ...edit, includeTaskId: current.id }, today);
    const next = reconcileRecurrences(roundTrip(updated), at('2024-03-02'));
    expect(next.tasks[0]).toMatchObject({ title: 'New', focusedMin: 0 });
    expect(next.tasks[1]).toEqual({ ...local.tasks[0], title: 'New' });
    expect(next.tasks[2]).toEqual(overdue);
    expect(next.archivedTasks).toEqual(archived.archivedTasks);
    const futureOnly = changeTaskSeries(local, 'a', edit, today);
    expect(futureOnly.tasks).toEqual(local.tasks);
    expect(reconcileRecurrences(futureOnly, at('2024-03-02')).tasks[0].title).toBe('New');
  });

  it('skips the next available date, pauses without backfilling, and leaves money schedules untouched', () => {
    const bill = createSeries('bill', rule, billSource, now);
    const state = reconcileRecurrences({ ...start(), recurrenceSeries: [...start().recurrenceSeries, bill] }, now);
    expect(changeTaskSeries(state, 'bill', { type: 'ended' }, now)).toBe(state);
    const skipped = changeTaskSeries(state, 'a', { type: 'skip', date: '2024-02-29' }, now);
    const series = skipped.recurrenceSeries[0];
    if (series.kind !== 'task') throw new Error('Expected task series');
    expect(nextTaskDate(series, taskScheduleDates(skipped).get('a'))).toBe('2024-03-01');
    const paused = changeTaskSeries(skipped, 'a', { type: 'paused' }, now);
    const resumed = changeTaskSeries(roundTrip(paused), 'a', { type: 'active' }, at('2024-03-10'));
    const latest = reconcileRecurrences(resumed, at('2024-03-10'));
    expect(latest.tasks.map(t => t.dueDate)).toEqual(['2024-03-10', '2024-02-28']);
    const ended = changeTaskSeries(latest, 'a', { type: 'ended' }, at('2024-03-10'));
    expect(changeTaskSeries(ended, 'a', { type: 'active' }, at('2024-03-15'))).toBe(ended);
    expect(roundTrip(ended).tasks).toEqual(latest.tasks);
  });
});
