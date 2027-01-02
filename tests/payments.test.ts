import { describe, expect, it } from 'vitest';
import { formatMoney } from '../src/lib/dates';
import { getMonthFinance } from '../src/lib/metrics';
import { parseBackup } from '../src/lib/migrations';
import { parseAmount, sumAmounts } from '../src/lib/money';
import {
  addPayment, changePaymentSeries, editTransaction, paymentSchedule, transactionsCsv,
  type PaymentEntry, type RepeatPayment,
} from '../src/lib/payments';
import { confirmBill, reconcileRecurrences, removeRecord, restoreRecord } from '../src/lib/recurrenceActions';
import { createBlankState } from '../src/lib/seed';
import { createSyncCode, parseSyncCode } from '../src/lib/storage';
import { startTaskSeries } from '../src/lib/taskRecurrence';
import { taskSource } from './fixtures';

const at = (date: string) => new Date(date + 'T12:00:00').getTime();
const day = '2024-01-31';
const now = at(day);
const bill: PaymentEntry = { type: 'expense', category: 'Utilities', description: 'Water, "meter"', amount: 12.34, date: day };
const repeat: RepeatPayment = { rule: { frequency: 'monthly', startDate: day }, postingMode: 'confirm' };
const create = () => addPayment(createBlankState(), 'bill', bill, repeat, now);

describe('monetary precision', () => {
  it('rejects rounding, overflow and invalid amounts, and accepts unchanged historical values', () => {
    for (const value of ['0', '', '1.235', '-1', 'Infinity', '1e4', '9007199254740993', '89000000000000.01']) {
      expect(parseAmount(value)).toBeNull();
    }
    expect(parseAmount('12.345', 12.345)).toBe(12.345);
    expect(parseAmount('12.346', 12.345)).toBeNull();
    expect(parseAmount('0.10')).toBe(0.1);
    expect(parseAmount('.01')).toBe(0.01);
    expect(sumAmounts([0.1, 0.2])).toBe(0.3);
    expect(formatMoney(12.34, 'NGN')).toBe('₦12.34');
    expect(formatMoney(12.345, 'USD')).toBe('$12.345');
  });

  it('sums posted income, category expenses and net without accumulating floating point drift', () => {
    let state = createBlankState();
    for (const [i, amount] of [0.1, 0.2, 0.4].entries()) {
      state = addPayment(state, 'one' + i, { ...bill, amount, type: i === 2 ? 'income' : 'expense' }, undefined, now);
    }
    expect(getMonthFinance(state, '2024-01')).toMatchObject({
      income: 0.4, expense: 0.3, byCategory: { Utilities: 0.3 }, net: 0.1, count: 3,
    });
  });
});

describe('payment schedules', () => {
  it('projects only eligible future dates without creating ledger entries or including tasks', () => {
    const state = startTaskSeries(create(), 'task', repeat.rule, taskSource.template, now);
    const generated = reconcileRecurrences(state, now);
    const { pending, upcoming, schedules } = paymentSchedule(generated, day);
    expect(schedules.map(s => s.id)).toEqual(['bill']);
    expect(upcoming.map(p => p.date)).toEqual(['2024-02-29']);
    expect(pending).toHaveLength(1);
    expect(getMonthFinance(generated, '2024-01').count).toBe(0);
    expect(getMonthFinance(generated, '2024-02').count).toBe(0);
    expect(transactionsCsv(generated, '2024-01')).toBe('Date,Type,Category,Description,Amount');
    expect(generated.transactions).toHaveLength(0);
    expect(changePaymentSeries(generated, 'task', { type: 'ended' }, now)).toBe(generated);
    expect(addPayment(generated, 'bill', bill, repeat, now)).toBe(generated);
  });

  it('posts once on the actual date, keeps the original key through edits, export, deletion and undo', () => {
    const state = reconcileRecurrences(create(), now);
    const key = state.pendingBills[0].occurrence.occurrenceKey;
    const paidAt = at('2024-02-02');
    const paid = confirmBill(state, key, { amount: 15.01, date: '2024-02-01' }, paidAt);
    expect(confirmBill(paid, key, bill, paidAt)).toBe(paid);
    const tx = paid.transactions[0];
    expect(() => editTransaction(paid, tx.id, { ...bill, date: '2024-02-03' }, paidAt)).toThrow();
    const changed = editTransaction(paid, tx.id, { ...bill, amount: 13.45, date: '2024-02-02' }, paidAt);
    expect(changed.transactions[0].occurrence).toEqual(tx.occurrence);
    expect(getMonthFinance(changed, '2024-01').expense).toBe(0);
    expect(getMonthFinance(changed, '2024-02').expense).toBe(13.45);
    expect(transactionsCsv(changed, '2024-02')).toContain('2024-02-02,expense,"Utilities","Water, ""meter""",13.45');
    const deleted = removeRecord(changed, 'transactions', tx.id);
    const restored = parseSyncCode(createSyncCode(deleted));
    expect(reconcileRecurrences(restored, paidAt).pendingBills).toHaveLength(0);
    expect(restoreRecord(restored, 'transactions', changed.transactions[0])).toEqual(changed);
  });

  it('preserves outstanding bills and paid history when switching future entries to automatic posting', () => {
    const feb = at('2024-02-29');
    const due = reconcileRecurrences(create(), feb);
    const before = confirmBill(due, due.pendingBills[0].occurrence.occurrenceKey, bill, feb);
    const changed = changePaymentSeries(before, 'bill', {
      type: 'edit', entry: { ...bill, amount: 45 }, repeat: { ...repeat, postingMode: 'automatic' },
    }, feb);
    const latest = reconcileRecurrences(parseBackup(JSON.stringify(changed)), at('2024-03-31'));
    expect(latest.pendingBills).toEqual(before.pendingBills);
    expect(latest.transactions).toHaveLength(2);
    expect(latest.transactions[0]).toMatchObject({ date: '2024-03-31', amount: 45 });
    expect(latest.transactions[1]).toEqual(before.transactions[0]);
    expect(getMonthFinance(latest, '2024-02').count).toBe(0);
    expect(reconcileRecurrences(latest, at('2024-03-31'))).toBe(latest);
  });

  it('projects the 30-day boundary, respects exclusions, pauses and ends without deleting obligations', () => {
    const daily: RepeatPayment = { ...repeat, rule: { ...repeat.rule, frequency: 'daily' } };
    const due = reconcileRecurrences(addPayment(createBlankState(), 'bill', bill, daily, now), now);
    const skipped = changePaymentSeries(due, 'bill', { type: 'skip', date: '2024-02-01' }, now);
    const dates = paymentSchedule(skipped, day).upcoming.map(p => p.date);
    expect(dates).toHaveLength(29);
    expect(dates[0]).toBe('2024-02-02');
    expect(dates.at(-1)).toBe('2024-03-01');
    const paused = changePaymentSeries(skipped, 'bill', { type: 'paused' }, now);
    expect(paymentSchedule(paused, day).upcoming).toEqual([]);
    const resumed = changePaymentSeries(paused, 'bill', { type: 'active' }, at('2024-02-10'));
    const caughtUp = reconcileRecurrences(resumed, at('2024-02-10'));
    const ended = changePaymentSeries(caughtUp, 'bill', { type: 'ended' }, at('2024-02-10'));
    expect(ended.pendingBills.map(t => t.date)).toEqual([day, '2024-02-10']);
    expect(paymentSchedule(ended, day).upcoming).toEqual([]);
    expect(reconcileRecurrences(ended, at('2025-01-31'))).toBe(ended);
  });

  it('keeps a skipped pending receipt excluded after backup restore and can undo it exactly once', () => {
    const due = reconcileRecurrences(create(), now);
    const row = due.pendingBills[0];
    const skipped = removeRecord(due, 'pendingBills', row.id);
    const restored = parseSyncCode(createSyncCode(skipped));
    const undo = restoreRecord(restored, 'pendingBills', row);
    expect(undo).toEqual(due);
    expect(restoreRecord(undo, 'pendingBills', row)).toBe(undo);
    expect(confirmBill(restored, row.occurrence.occurrenceKey, bill, now)).toBe(restored);
  });
});
