import { describe, expect, it } from 'vitest';
import type { AppState, RecurrenceRule, RecurrenceSeries } from '../src/types';
import { archiveCompletedTasks, restoreTasks, updateTask } from '../src/lib/actions';
import { getMonthFinance } from '../src/lib/metrics';
import { migrateWorkspace, parseBackup } from '../src/lib/migrations';
import { dueAfter, dueOnOrAfter, occurrenceFor } from '../src/lib/recurrence';
import {
  confirmBill, createSeries, reconcileRecurrences, removeRecord, restoreRecord, reviseSeries, setSeriesStatus, skipScheduledDate,
} from '../src/lib/recurrenceActions';
import { createBlankState } from '../src/lib/seed';
import { createSyncCode, parseSyncCode } from '../src/lib/storage';
import { billSource, taskSource } from './fixtures';

const at = (day: string) => new Date(day + 'T12:00:00').getTime();
const daily: RecurrenceRule = { frequency: 'daily', startDate: '2024-02-28' };
const now = at(daily.startDate);
const task = createSeries('routine', daily, taskSource, now);
const bill = createSeries('bill', daily, billSource, now);
const salary = createSeries('salary', daily, { ...billSource, kind: 'income', postingMode: 'automatic' }, now);
const workspace = (...recurrenceSeries: RecurrenceSeries[]): AppState => ({ ...createBlankState(), recurrenceSeries });

describe('calendar recurrence', () => {
  it.each<[RecurrenceRule['frequency'], string, string, string]>([
    ['weekdays', '2024-03-09', '2024-03-01', '2024-03-11'],
    ['weekdays', '2024-03-10', '2024-03-10', '2024-03-11'],
    ['weekdays', '2024-03-08', '2024-03-08', '2024-03-08'],
    ['weekly', '2023-12-31', '2024-01-01', '2024-01-07'],
    ['weekly', '2024-03-01', '2024-03-15', '2024-03-15'],
    ['monthly', '2023-01-31', '2023-02-01', '2023-02-28'],
    ['monthly', '2024-01-30', '2024-02-28', '2024-02-29'],
    ['monthly', '2024-01-15', '2024-12-31', '2025-01-15'],
    ['daily', '2024-01-15', '2023-12-31', '2024-01-15'],
  ])('%s from %s on or after %s gives %s', (frequency, startDate, from, expected) => {
    expect(dueOnOrAfter({ frequency, startDate }, from)).toBe(expected);
  });

  it('returns to the original anchor after short months and stops at the inclusive end', () => {
    const rule: RecurrenceRule = { frequency: 'monthly', startDate: '2024-01-31', endDate: '2024-05-31' };
    const dates = [];
    for (let day: string | null = rule.startDate; day; day = dueAfter(rule, day)) dates.push(day);
    expect(dates).toEqual(['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30', '2024-05-31']);
    expect(dueAfter(daily, '9999-12-31')).toBeNull();
    expect(dueOnOrAfter({ ...rule, frequency: 'weekdays', startDate: '2024-05-04', endDate: '2024-05-05' }, '2024-05-04')).toBeNull();
  });

  it('rejects malformed days, rollover and inverted ranges', () => {
    for (const startDate of ['2023-02-29', '2024-04-31', '2024-5-07', 'not a date']) {
      expect(() => dueOnOrAfter({ ...daily, startDate }, '2024-12-01')).toThrow();
    }
    expect(() => dueOnOrAfter({ ...daily, endDate: '2023-12-01' }, '2024-12-01')).toThrow();
  });
});

describe('one record per scheduled date', () => {
  it('catches up overdue tasks independently with fresh subtasks, no future entries and no input mutations', () => {
    const before = workspace(task);
    expect(reconcileRecurrences(before, now - 86400000)).toBe(before);
    const after = reconcileRecurrences(before, at('2024-03-01'));
    expect(after.tasks.map(t => t.dueDate)).toEqual(['2024-03-01', '2024-02-29', '2024-02-28']);
    expect(after.tasks[0]).toMatchObject({ title: 'Plan the day', status: 'todo', focusedMin: 0, starred: true });
    expect(after.tasks.every(t => !t.completedAt && t.subtasks.every(s => !s.done))).toBe(true);
    expect(new Set(after.tasks.flatMap(t => t.subtasks.map(s => s.id))).size).toBe(6);
    expect(after.recurrenceSeries[0].nextDueDate).toBe('2024-03-02');
    expect(reconcileRecurrences(after, at('2024-03-01'))).toBe(after);
    expect(reconcileRecurrences(after, now)).toBe(after);
    expect(before).toEqual(workspace(task));
  });

  it('replays stale cursors against edited, archived and excluded tasks and supports undo', () => {
    let state = reconcileRecurrences(workspace(task), at('2024-03-01'));
    const [first, second, third] = state.tasks;
    state = updateTask(state, first.id, { dueDate: '2024-03-25', occurrence: undefined });
    state = archiveCompletedTasks(updateTask(state, second.id, { status: 'done' }));
    state = removeRecord(state, 'tasks', third.id);
    const reset = parseSyncCode(createSyncCode({ ...state, recurrenceSeries: [task] }));
    expect(reconcileRecurrences(reset, at('2024-03-01'))).toEqual(state);
    expect(state.tasks[0].occurrence).toEqual(first.occurrence);
    expect(state.archivedTasks[0].completedAt).toBeTruthy();
    expect(state.recurrenceExclusions).toEqual([third.occurrence]);
    const restored = restoreTasks(restoreRecord(state, 'tasks', third), new Set([second.id]));
    expect(restored.recurrenceExclusions).toEqual([]);
    expect(restored.tasks).toHaveLength(3);
    expect(restoreRecord(restored, 'tasks', third)).toBe(restored);
  });

  it('separates pending from posted money and confirms once with the actual amount and date', () => {
    const state = reconcileRecurrences(workspace(bill, salary), now);
    expect(getMonthFinance(state, '2024-02')).toMatchObject({ income: 12.75, expense: 0, count: 1 });
    expect(state.pendingBills).toHaveLength(1);
    const key = state.pendingBills[0].occurrence.occurrenceKey;
    const payment = { amount: 14.25, date: '2024-03-01' };
    expect(() => confirmBill(state, key, payment, now)).toThrow();
    expect(() => confirmBill(state, key, { amount: 0, date: daily.startDate }, now)).toThrow();
    const paid = confirmBill(state, key, payment, at(payment.date));
    expect(paid.pendingBills).toEqual([]);
    expect(getMonthFinance(paid, '2024-03').expense).toBe(14.25);
    expect(confirmBill(paid, key, payment, at(payment.date))).toBe(paid);
    expect(paid.transactions[0].occurrence?.occurrenceDate).toBe(daily.startDate);
    for (const current of [state, paid]) {
      const imported = parseBackup(JSON.stringify({ ...current, recurrenceSeries: [bill, salary] }));
      expect(reconcileRecurrences(imported, now)).toEqual(current);
    }
    const deleted = removeRecord(paid, 'transactions', paid.transactions[0].id);
    expect(reconcileRecurrences({ ...deleted, recurrenceSeries: [bill, salary] }, now)).toEqual(deleted);
    expect(restoreRecord(deleted, 'transactions', paid.transactions[0])).toEqual(paid);
    const skipped = removeRecord(state, 'pendingBills', state.pendingBills[0].id);
    expect(reconcileRecurrences({ ...skipped, recurrenceSeries: [bill, salary] }, now)).toEqual(skipped);
  });

  it('skips paused dates, preserves the monthly anchor and never rewrites prior bills', () => {
    const rule: RecurrenceRule = { frequency: 'monthly', startDate: '2024-01-31' };
    const monthly = createSeries('monthly', rule, billSource, at(rule.startDate));
    const first = reconcileRecurrences(workspace(monthly), now);
    const paused = setSeriesStatus(first.recurrenceSeries[0], 'paused', now);
    const march = at('2024-03-05');
    const waiting = { ...first, recurrenceSeries: [paused] };
    expect(reconcileRecurrences(waiting, march)).toBe(waiting);
    const resumed = setSeriesStatus(paused, 'active', march);
    expect(resumed.nextDueDate).toBe('2024-03-31');
    const revised = reviseSeries(resumed, rule, { ...billSource, template: { ...billSource.template, amount: 25 } }, march);
    const latest = reconcileRecurrences({ ...first, recurrenceSeries: [revised] }, at('2024-03-31'));
    expect(latest.pendingBills.map(b => b.amount)).toEqual([12.75, 25]);
    expect(migrateWorkspace(latest)).toEqual(latest);
    const ended = setSeriesStatus(latest.recurrenceSeries[0], 'ended', at('2024-04-01'));
    expect(setSeriesStatus(ended, 'active', at('2024-04-05'))).toBe(ended);
    const closed = { ...latest, recurrenceSeries: [ended] };
    expect(reconcileRecurrences(closed, at('2025-03-01'))).toBe(closed);
    expect(() => setSeriesStatus(monthly, 'paused', march)).toThrow();
  });

  it('does not regenerate skipped dates and avoids ID collisions with unrelated records', () => {
    const ref = occurrenceFor(task.id, daily.startDate);
    const existing = { ...reconcileRecurrences(workspace(task), now).tasks[0], occurrence: undefined };
    const source = skipScheduledDate({ ...workspace(task), tasks: [existing] }, task.id, '2024-02-29');
    expect(skipScheduledDate(source, task.id, '2024-02-29')).toBe(source);
    expect(skipScheduledDate(source, task.id, '2024-02-27')).toBe(source);
    const result = reconcileRecurrences(source, at('2024-02-29'));
    expect(result.tasks).toHaveLength(2);
    expect(result.tasks[0].occurrence).toEqual(ref);
    expect(result.tasks[0].id).not.toBe(existing.id);
    expect(migrateWorkspace(result)).toEqual(result);
  });

  it('rejects ambiguous, orphaned, duplicate and incomplete recurrence imports', () => {
    const state = reconcileRecurrences(workspace(task, bill), now);
    const [t] = state.tasks;
    const [payment] = state.pendingBills;
    for (const patch of [
      { tasks: [t, { ...t, id: 'other' }] },
      { tasks: [{ ...t, occurrence: { ...t.occurrence, occurrenceKey: 'wrong' } }] },
      { tasks: [] }, { pendingBills: [] }, { recurrenceSeries: [] },
      { recurrenceSeries: [task, task, bill] }, { recurrenceExclusions: [t.occurrence] },
      { archivedTasks: [{ ...t, id: 'archived', status: 'done' }] },
      { transactions: [{ ...payment, id: 'other' }] },
      { pendingBills: [{ ...payment, type: 'income' }] },
      { pendingBills: [{ ...payment, date: '2024-03-02' }] },
      { recurrenceSeries: [{ ...task, nextDueDate: '2024-03-01' }, bill] },
      { recurrenceSeries: [{ ...task, rule: { ...daily, startDate: '2024-02-30' } }, bill] },
      { recurrenceSeries: [task, { ...bill, postingMode: undefined }] },
      { recurrenceSeries: [task, { ...bill, template: { ...bill.template, amount: -5 } }] },
    ]) expect(() => migrateWorkspace({ ...state, ...patch })).toThrow();
  });
});
