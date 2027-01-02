import type { AppState, PaymentSchedule, RecurrenceRule, RecurrenceSeries, Transaction } from '../types';
import { addTransaction } from './actions';
import { addDays, toDateKey } from './dates';
import { dueAfter, isCalendarDay, nextAvailableDate, usedDates } from './recurrence';
import { createSeries, reviseSeries, setSeriesStatus, skipScheduledDate } from './recurrenceActions';

export type PaymentSeries = Extract<RecurrenceSeries, PaymentSchedule>;
export type PendingPayment = AppState['pendingBills'][number];
export type PaymentEntry = Pick<Transaction, 'type' | 'amount' | 'category' | 'description' | 'date'>;
export type RepeatPayment = { rule: RecurrenceRule; postingMode: PaymentSchedule['postingMode'] };

function paymentSource(entry: PaymentEntry, repeat: RepeatPayment): PaymentSchedule {
  const { amount, category, description, type } = entry;
  return { kind: type, postingMode: repeat.postingMode, template: { amount, category, description } };
}

// Series and one-off entries are mutually exclusive. The store generates
// due dates during the same edit and checkpoints larger backlogs.
export function addPayment(state: AppState, id: string, entry: PaymentEntry, repeat: RepeatPayment | undefined, now: number): AppState {
  if (!repeat) return addTransaction(state, { ...entry, id });
  if (state.recurrenceSeries.some(s => s.id === id)) return state;
  const series = createSeries(id, repeat.rule, paymentSource(entry, repeat), now);
  return { ...state, recurrenceSeries: [series, ...state.recurrenceSeries] };
}

export function editTransaction(state: AppState, id: string, entry: PaymentEntry, now: number): AppState {
  const tx = state.transactions.find(t => t.id === id);
  if (!tx || tx.type !== entry.type) return state;
  const { amount, date, category, description } = entry;
  if (!isCalendarDay(date) || (tx.occurrence && date > toDateKey(new Date(now)) && date !== tx.date) ||
      !Number.isFinite(amount) || amount <= 0) throw new Error('Invalid transaction date or amount.');
  return { ...state, transactions: state.transactions.map(t => t === tx ? { ...t, amount, date, category, description } : t) };
}

export type PaymentChange =
  | { type: 'active' | 'paused' | 'ended' }
  | { type: 'skip'; date: string }
  | { type: 'edit'; entry: PaymentEntry; repeat: RepeatPayment };

export function changePaymentSeries(state: AppState, id: string, change: PaymentChange, now: number): AppState {
  const series = state.recurrenceSeries.find(s => s.id === id);
  if (!series || series.kind === 'task' || series.status === 'ended') return state;
  if (change.type === 'skip') return skipScheduledDate(state, id, change.date);
  const next = change.type === 'edit'
    ? reviseSeries(series, change.repeat.rule, paymentSource(change.entry, change.repeat), now)
    : setSeriesStatus(series, change.type, now);
  return { ...state, recurrenceSeries: state.recurrenceSeries.map(s => s === series ? next : s) };
}

export function paymentSchedule(state: AppState, today: string) {
  const used = usedDates(state, 'payments');
  const schedules = state.recurrenceSeries.filter(s => s.kind !== 'task');
  const pending = [...state.pendingBills].sort((a, b) => a.date.localeCompare(b.date));
  const upcoming: { series: PaymentSeries; date: string }[] = [];
  const tomorrow = addDays(today, 1);
  const through = addDays(today, 30);
  for (const series of schedules) {
    if (series.status !== 'active') continue;
    const dates = used.get(series.id);
    let day = nextAvailableDate(series, dates, tomorrow);
    while (day && day <= through) {
      if (!dates?.has(day)) upcoming.push({ series, date: day });
      day = dueAfter(series.rule, day);
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date));
  return { pending, upcoming, schedules, used };
}

export function transactionsCsv(state: AppState, month: string) {
  const quote = (value: string) => '"' + value.replace(/"/g, '""') + '"';
  const rows = ['Date,Type,Category,Description,Amount'];
  for (const tx of state.transactions) {
    if (tx.date.startsWith(month)) rows.push([tx.date, tx.type, quote(tx.category), quote(tx.description), tx.amount].join(','));
  }
  return rows.join('\n');
}
