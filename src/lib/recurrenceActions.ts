import type { AppState, Occurrence, PaymentSchedule, RecurrenceRule, RecurrenceSeries, Task, TaskSchedule, Transaction } from '../types';
import { toDateKey } from './dates';
import { dueAfter, dueOnOrAfter, isCalendarDay, isDue, occurrenceFor } from './recurrence';

type SeriesInput = TaskSchedule | (Omit<PaymentSchedule, 'postingMode'> & { postingMode?: PaymentSchedule['postingMode'] });

export function createSeries(id: string, rule: RecurrenceRule, input: SeriesInput, now: number): RecurrenceSeries {
  const source = input.kind === 'task' ? input : { ...input, postingMode: input.postingMode ?? 'confirm' };
  return {
    ...source, id, rule, effectiveFrom: rule.startDate, nextDueDate: dueOnOrAfter(rule, rule.startDate),
    status: 'active', createdAt: now, updatedAt: now,
  };
}

// Change the next unmaterialized dates only. Existing records (including
// outstanding bills) own their data and never read from the current template.
export function reviseSeries(series: RecurrenceSeries, rule: RecurrenceRule, input: SeriesInput, now: number): RecurrenceSeries {
  const today = toDateKey(new Date(now));
  if (series.status === 'ended' || input.kind !== series.kind ||
      (series.status === 'active' && series.nextDueDate && series.nextDueDate < today)) {
    throw new Error('Cannot revise an ended, incompatible or overdue series.');
  }
  const next = createSeries(series.id, rule, input, now);
  const effectiveFrom = today > rule.startDate ? today : rule.startDate;
  return {
    ...next, createdAt: series.createdAt, status: series.status, effectiveFrom,
    nextDueDate: dueOnOrAfter(rule, effectiveFrom),
  };
}

export function setSeriesStatus(series: RecurrenceSeries, status: RecurrenceSeries['status'], now: number): RecurrenceSeries {
  if (series.status === 'ended' || series.status === status) return series;
  const today = toDateKey(new Date(now));
  if (status === 'active') {
    const effectiveFrom = today > series.effectiveFrom ? today : series.effectiveFrom;
    return { ...series, status, updatedAt: now, effectiveFrom, nextDueDate: dueOnOrAfter(series.rule, effectiveFrom) };
  }
  if (series.status === 'active' && series.nextDueDate && series.nextDueDate < today) {
    throw new Error('Finish catching up before stopping this series.');
  }
  return { ...series, status, updatedAt: now };
}

function indexRecords(state: AppState) {
  const seen = new Set(state.recurrenceExclusions.map(ref => ref.occurrenceKey));
  const ids = new Set<string>();
  for (const rows of [state.tasks, state.archivedTasks, state.transactions, state.pendingBills]) {
    for (const row of rows) {
      ids.add(row.id);
      if (row.occurrence) seen.add(row.occurrence.occurrenceKey);
    }
  }
  return { seen, ids };
}

// Skip a scheduled entry before generation. For an existing entry, removal
// records the same exclusion together with the deletion.
export function skipScheduledDate(state: AppState, seriesId: string, day: string): AppState {
  const series = state.recurrenceSeries.find(s => s.id === seriesId);
  if (!series || series.status !== 'active' || !series.nextDueDate || day < series.nextDueDate ||
      dueOnOrAfter(series.rule, day) !== day) return state;
  const ref = occurrenceFor(seriesId, day);
  if (indexRecords(state).seen.has(ref.occurrenceKey)) return state;
  return { ...state, recurrenceExclusions: [...state.recurrenceExclusions, ref] };
}

function createTask(series: TaskSchedule, occurrence: Occurrence, id: string, now: number): Task {
  return {
    ...series.template, id, occurrence, status: 'todo', focusedMin: 0, createdAt: now,
    dueDate: occurrence.occurrenceDate,
    subtasks: series.template.subtasks.map((title, i) => ({ id: id + ':' + i, title, done: false })),
  };
}

export const BATCH_SIZE = 128;

// One invocation makes at most one batch of calendar advances, including
// previously consumed dates. Persist the records and cursors together.
export function reconcileRecurrences(state: AppState, now: number, limit = BATCH_SIZE): AppState {
  const today = toDateKey(new Date(now));
  if (!state.recurrenceSeries.some(s => isDue(s, today))) return state;
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid recurrence batch size.');
  const { seen, ids } = indexRecords(state);
  const tasks: Task[] = [];
  const transactions: Transaction[] = [];
  const pendingBills: AppState['pendingBills'] = [];
  const recurrenceSeries = state.recurrenceSeries.map(series => {
    if (!limit || !isDue(series, today)) return series;
    let day = series.nextDueDate;
    while (limit && day && day <= today) {
      limit--;
      const occurrence = occurrenceFor(series.id, day);
      const key = occurrence.occurrenceKey;
      if (!seen.has(key)) {
        seen.add(key);
        let id = 'rec:' + key;
        while (ids.has(id)) id += '_';
        ids.add(id);
        if (series.kind === 'task') {
          tasks.push(createTask(series, occurrence, id, now));
        } else {
          const tx = { ...series.template, id, occurrence, type: series.kind, date: day };
          if (series.postingMode === 'automatic') transactions.push(tx);
          else pendingBills.push(tx);
        }
      }
      day = dueAfter(series.rule, day);
    }
    return { ...series, nextDueDate: day };
  });
  return {
    ...state, recurrenceSeries,
    tasks: tasks.reverse().concat(state.tasks),
    transactions: transactions.reverse().concat(state.transactions),
    pendingBills: state.pendingBills.concat(pendingBills),
  };
}

export function confirmBill(state: AppState, key: string, actual: Pick<Transaction, 'amount' | 'date'>, now: number): AppState {
  const bill = state.pendingBills.find(t => t.occurrence.occurrenceKey === key);
  if (!bill || state.transactions.some(t => t.occurrence?.occurrenceKey === key)) return state;
  const today = toDateKey(new Date(now));
  if (!Number.isFinite(actual.amount) || actual.amount <= 0 || actual.date > today ||
      !isCalendarDay(actual.date)) {
    throw new Error('Invalid payment date or amount.');
  }
  return {
    ...state, pendingBills: state.pendingBills.filter(t => t !== bill),
    transactions: [{ ...bill, amount: actual.amount, date: actual.date }, ...state.transactions],
  };
}

type RecordList = 'tasks' | 'transactions' | 'pendingBills';

export function removeRecord(state: AppState, list: RecordList, id: string): AppState {
  const row = state[list].find(r => r.id === id);
  if (!row) return state;
  return {
    ...state, [list]: state[list].filter(r => r.id !== id),
    recurrenceExclusions: row.occurrence ? [...state.recurrenceExclusions, row.occurrence] : state.recurrenceExclusions,
  };
}

export function restoreRecord<K extends RecordList>(state: AppState, list: K, row: AppState[K][number]): AppState {
  const key = row.occurrence?.occurrenceKey;
  const other = list === 'tasks' ? state.archivedTasks : list === 'transactions' ? state.pendingBills : state.transactions;
  if (state[list].some(r => r.id === row.id) || other.some(r => r.id === row.id)) return state;
  if (key && !state.recurrenceExclusions.some(ref => ref.occurrenceKey === key)) return state;
  return {
    ...state, [list]: [row, ...state[list]],
    recurrenceExclusions: key ? state.recurrenceExclusions.filter(ref => ref.occurrenceKey !== key) : state.recurrenceExclusions,
  };
}
