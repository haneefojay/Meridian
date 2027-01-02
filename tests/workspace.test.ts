import 'fake-indexeddb/auto';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  commitWorkspace, DB_NAME, initializeWorkspace, LEGACY_KEY, MARKER,
  openWorkspaceDB, RevisionConflict, type Snapshot, type WorkspaceDB,
} from '../src/lib/workspaceDb';
import { WorkspaceStore } from '../src/lib/workspaceStore';
import { createBlankState, createSeedState } from '../src/lib/seed';
import { addDays, toDateKey } from '../src/lib/dates';
import { BATCH_SIZE, confirmBill, createSeries } from '../src/lib/recurrenceActions';
import { billSource, legacyFixture, previousWorkspace, taskSource } from './fixtures';

let db: WorkspaceDB;
const values = new Map<string, string>();
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => values.set(key, value),
};

beforeEach(async () => {
  values.clear();
  db = await openWorkspaceDB();
});

afterEach(async () => {
  vi.restoreAllMocks();
  db.close();
  await deleteDB(DB_NAME);
});

it('retains both original copies, migrates once and preserves the authoritative workspace', async () => {
  const raw = JSON.stringify(legacyFixture());
  values.set(LEGACY_KEY, raw);
  const [first, second] = await Promise.all([initializeWorkspace(db, storage), initializeWorkspace(db, storage)]);
  expect(first).toEqual(second);
  expect(first.current.state.settings.name).toBe('Ada 名 📝');
  expect(first.original).toBe(raw);
  expect(values.get(LEGACY_KEY)).toBe(raw);
  expect(values.get(MARKER)).toBe('5');
  const blank = await commitWorkspace(db, 1, createBlankState(), { replace: true });
  values.set(LEGACY_KEY, 'changed in old tab');
  expect(await initializeWorkspace(db, storage)).toEqual({ current: blank, original: raw });
  expect(await db.get('workspace', 'previous')).toEqual({ revision: 1, state: first.current.state });
});

it.each(['', '{', 'null', '{"version":42}', '{"version":1,"tasks":false}'])(
  'leaves invalid storage untouched and can retry after recovery %#', async raw => {
    values.set(LEGACY_KEY, raw);
    await expect(initializeWorkspace(db, storage)).rejects.toThrow();
    expect(values.get(LEGACY_KEY)).toBe(raw);
    expect(values.has(MARKER)).toBe(false);
    expect(await db.count('workspace')).toBe(0);
    expect(await db.count('migration')).toBe(0);
    values.set(LEGACY_KEY, JSON.stringify(createBlankState()));
    expect((await initializeWorkspace(db, storage)).current.state).toEqual(createBlankState());
  });

it('never reseeds after a partial loss or unsupported upgrade', async () => {
  values.set(MARKER, '2');
  await expect(initializeWorkspace(db, storage)).rejects.toThrow('missing');
  const future = { revision: 8, state: { ...createBlankState(), version: 6 as 5 } };
  await db.put('workspace', future, 'current');
  await db.put('migration', null, 'original');
  await expect(initializeWorkspace(db, storage)).rejects.toThrow();
  await expect(commitWorkspace(db, 8, createBlankState())).rejects.toThrow();
  expect(await db.get('workspace', 'current')).toEqual(future);
});

it('allows only one of two concurrent writes based on the same revision', async () => {
  const { current } = await initializeWorkspace(db, storage);
  const other = await openWorkspaceDB();
  try {
    const outcomes = await Promise.allSettled([
      commitWorkspace(db, current.revision, createBlankState()),
      commitWorkspace(other, current.revision, createSeedState()),
    ]);
    expect(outcomes.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.find(r => r.status === 'rejected')?.reason).toBeInstanceOf(RevisionConflict);
    expect((await db.get('workspace', 'current'))?.revision).toBe(2);
  } finally {
    other.close();
  }
});

it('coalesces rapid edits and keeps a rejected stale draft available for export', async () => {
  const { current, original } = await initializeWorkspace(db, storage);
  const a = new WorkspaceStore(db, current, original);
  const b = new WorkspaceStore(db, current, original);
  for (const name of ['A', 'Ad', 'Ada']) {
    a.update(s => ({ ...s, settings: { ...s.settings, name } }));
  }
  expect(a.read().status).toBe('saving');
  await vi.waitFor(() => expect(a.read().status).toBe('saved'));
  b.update(() => createBlankState());
  await vi.waitFor(() => expect(b.read().status).toBe('error'));
  expect(b.read().stale).toBe(true);
  expect(b.read().state).toEqual(createBlankState());
  expect((await db.get('workspace', 'current'))?.state.settings.name).toBe('Ada');
});

it('rolls back the backup and replacement together if the final write fails', async () => {
  const { current, original } = await initializeWorkspace(db, storage);
  const store = new WorkspaceStore(db, current, original);
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
    if (key === 'current') throw new DOMException('Disk full', 'QuotaExceededError');
    return put.call(this, value, key);
  });
  await expect(store.replace(createBlankState())).rejects.toThrow('Disk full');
  expect(store.read().state).toEqual(current.state);
  expect(await db.get('workspace', 'current')).toEqual(current);
  expect(await db.get('workspace', 'previous')).toBeUndefined();
});

it('reports storage errors until retry commits the latest changes', async () => {
  const { current, original } = await initializeWorkspace(db, storage);
  const store = new WorkspaceStore(db, current, original);
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
    throw new DOMException('Disk full', 'QuotaExceededError');
  });
  store.update(() => createBlankState());
  await vi.waitFor(() => expect(store.read().status).toBe('error'));
  expect(store.read().issue).toContain('Disk full');
  expect(await db.get('workspace', 'current')).toEqual(current);
  store.update(s => ({ ...s, settings: { ...s.settings, name: 'Recovered' } }));
  store.retry();
  await vi.waitFor(() => expect(store.read().status).toBe('saved'));
  expect((await db.get('workspace', 'current'))?.state.settings.name).toBe('Recovered');
});

it('upgrades existing IndexedDB v2 in place and rejects writes from older revisions', async () => {
  const state = createSeedState();
  await db.put('workspace', { revision: 7, state: { ...previousWorkspace(state), version: 2 } } as unknown as Snapshot, 'current');
  await db.put('migration', 'legacy backup', 'original');
  const first = await initializeWorkspace(db, storage);
  expect(first.current).toMatchObject({ state, revision: 8 });
  expect(first.original).toBe('legacy backup');
  expect(await initializeWorkspace(db, storage)).toEqual(first);
  await expect(commitWorkspace(db, 7, state)).rejects.toThrow(RevisionConflict);
});

async function openStore() {
  const { current, original } = await initializeWorkspace(db, storage);
  return new WorkspaceStore(db, current, original);
}

const startTimer = { type: 'toggle', id: 'single' } as const;
const expire = { type: 'expire' } as const;
const at = Date.now();

it('arbitrates two simultaneous expirations with one task update and one completion signal', async () => {
  const a = await openStore();
  const before = a.read().state;
  const feedback = vi.fn();
  a.dispatchTimer(startTimer, at, feedback);
  await vi.waitFor(() => expect(a.read().status).toBe('saved'));
  const b = await openStore();
  for (const tab of [a, b]) {
    tab.dispatchTimer(expire, at + 1500000, feedback);
    tab.dispatchTimer(expire, at + 1500000, feedback);
  }
  await vi.waitFor(() => expect([a.read().status, b.read().status]).toEqual(['saved', 'saved']));
  expect(feedback).toHaveBeenCalledTimes(1);
  const latest = await openStore();
  for (const tab of [a, b, latest]) {
    expect(tab.read().state.tasks[0].focusedMin).toBe(before.tasks[0].focusedMin + 25);
    expect(tab.read().state.focusSessions).toHaveLength(before.focusSessions.length + 1);
    expect(tab.read().timer).toMatchObject({ runId: 'break_single', completedFocus: 1, mode: 'short' });
  }
});

it('keeps a run recoverable and withholds feedback until the completion write succeeds', async () => {
  const store = await openStore();
  const feedback = vi.fn();
  store.dispatchTimer(startTimer, at, feedback);
  await vi.waitFor(() => expect(store.read().status).toBe('saved'));
  const before = await db.get('workspace', 'current');
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
    throw new DOMException('Disk full', 'QuotaExceededError');
  });
  store.dispatchTimer(expire, at + 1500000, feedback);
  await vi.waitFor(() => expect(store.read().status).toBe('error'));
  expect(await db.get('workspace', 'current')).toEqual(before);
  expect(feedback).not.toHaveBeenCalled();
  store.retry();
  await vi.waitFor(() => expect(store.read().status).toBe('saved'));
  expect(feedback).toHaveBeenCalledOnce();
  expect((await openStore()).read().timer).toMatchObject({ runId: 'break_single', completedFocus: 1 });
});

it('retains paused time alongside edits and clears only runtime on import', async () => {
  const store = await openStore();
  store.dispatchTimer(startTimer, at, vi.fn());
  store.dispatchTimer(startTimer, at + 65432, vi.fn());
  store.update(s => ({ ...s, settings: { ...s.settings, focusMinutes: 50 } }));
  await vi.waitFor(() => expect(store.read().status).toBe('saved'));
  const restored = await openStore();
  expect(restored.read().timer).toMatchObject({ durationMs: 1500000, elapsedMs: 65432, startedAtMs: null });
  expect(restored.read().state).not.toHaveProperty('timer');
  await restored.replace(restored.read().state);
  expect((await openStore()).read().timer).toMatchObject({ durationMs: 3000000, runId: null });
  expect((await db.get('workspace', 'previous'))?.timer).toBeUndefined();
});

it.each([true, false])('preserves a v3 timer during upgrade, running = %s', async running => {
  const state = createSeedState();
  const { name, currency, dailyFocusGoal, focusMinutes, shortBreakMinutes, longBreakMinutes, soundEnabled, theme } = state.settings;
  const settings = { name, currency, dailyFocusGoal, focusMinutes, shortBreakMinutes, longBreakMinutes, soundEnabled, theme };
  const timer = {
    mode: 'focus', durationMs: 1500000, elapsedMs: 45000, startedAtMs: running ? at : null,
    runId: 'old', taskId: 't1', label: 'Previously running',
  };
  const old = { revision: 3, state: { ...previousWorkspace(state), version: 3, settings }, timer };
  await db.put('workspace', old as unknown as Snapshot, 'current');
  await db.put('migration', null, 'original');
  const store = await openStore();
  expect(store.read().timer).toEqual({ ...timer, completedFocus: 0 });
  expect(store.read().state).toEqual(state);
  expect((await openStore()).read().timer).toEqual(store.read().timer);
  expect((await db.get('workspace', 'current'))?.revision).toBe(4);
});

it('preserves the cycle across reload and duration changes and clears it on replacement', async () => {
  const store = await openStore();
  const feedback = vi.fn();
  store.dispatchTimer(startTimer, at, feedback);
  store.dispatchTimer(expire, at + 1500000, feedback);
  await vi.waitFor(() => expect(store.read().status).toBe('saved'));
  const next = await openStore();
  expect(next.read().timer).toMatchObject({ mode: 'short', completedFocus: 1, startedAtMs: at + 1500000 });
  next.dispatchTimer(expire, at + 1800000, feedback);
  next.update(s => ({ ...s, settings: { ...s.settings, focusMinutes: 30 } }));
  await vi.waitFor(() => expect(next.read().status).toBe('saved'));
  expect(next.read().timer).toMatchObject({ mode: 'focus', durationMs: 1800000, completedFocus: 1 });
  await next.replace(next.read().state);
  expect((await openStore()).read().timer.completedFocus).toBe(0);
});

it('updates a waiting break but freezes the running interval and clears progress when cycles are disabled', async () => {
  const store = await openStore();
  const feedback = vi.fn();
  store.update(s => ({ ...s, settings: { ...s.settings, autoStartBreaks: false } }));
  store.dispatchTimer(startTimer, at, feedback);
  store.dispatchTimer(expire, at + 1500000, feedback);
  store.update(s => ({ ...s, settings: { ...s.settings, shortBreakMinutes: 8 } }));
  expect(store.read().timer).toMatchObject({ mode: 'short', durationMs: 480000, completedFocus: 1 });
  store.dispatchTimer({ type: 'toggle', id: 'break' }, at + 1501000, feedback);
  store.update(s => ({ ...s, settings: { ...s.settings, shortBreakMinutes: 6, pomodoroEnabled: false } }));
  await vi.waitFor(() => expect(store.read().status).toBe('saved'));
  expect((await openStore()).read().timer).toMatchObject({ durationMs: 480000, completedFocus: 0 });
});

it.each([true, false])('migrates v4 without resetting a fourth-cycle break, running = %s', async running => {
  const state = createSeedState();
  state.settings.keepScreenAwake = true;
  const timer = {
    mode: 'long', durationMs: 900000, elapsedMs: 45000, startedAtMs: running ? at : null,
    runId: 'break_old', taskId: 't1', label: 'Old break', completedFocus: 4,
  };
  const old = { revision: 21, editRevision: 8, state: previousWorkspace(state), timer };
  await db.put('workspace', old as unknown as Snapshot, 'current');
  await db.put('migration', null, 'original');
  const { current } = await initializeWorkspace(db, storage);
  expect(current).toEqual({ revision: 22, editRevision: 22, state, timer });
  expect((await initializeWorkspace(db, storage)).current).toEqual(current);
  await expect(commitWorkspace(db, 21, state)).rejects.toThrow(RevisionConflict);
});

const dailyRule = { frequency: 'daily', startDate: toDateKey() } as const;

it('generates on creation and replacement and keeps the pre-import backup', async () => {
  const store = await openStore();
  store.update(s => ({ ...s, recurrenceSeries: [createSeries('work', dailyRule, taskSource, at)] }));
  await vi.waitFor(() => expect(store.read().status).toBe('saved'));
  const created = store.read().state;
  expect(created.tasks.filter(t => t.occurrence)).toHaveLength(1);
  await store.replace({ ...createBlankState(), recurrenceSeries: [createSeries('bill', dailyRule, billSource, at)] });
  expect(store.read().state.pendingBills).toHaveLength(1);
  expect(store.read().state.transactions).toHaveLength(0);
  expect((await db.get('workspace', 'previous'))?.state).toEqual(created);
  const snapshot = await db.get('workspace', 'current');
  store.catchUp();
  expect(await db.get('workspace', 'current')).toEqual(snapshot);
});

it('persists only one confirmation when two tabs record the same bill', async () => {
  const a = await openStore();
  await a.replace({ ...createBlankState(), recurrenceSeries: [createSeries('bill', dailyRule, billSource, at)] });
  const b = await openStore();
  const occurrence = a.read().state.pendingBills[0].occurrence;
  for (const tab of [a, b]) {
    tab.update(s => confirmBill(s, occurrence.occurrenceKey, { amount: 99.99, date: toDateKey() }, Date.now()));
  }
  await vi.waitFor(() => expect([a.read().status, b.read().status].sort()).toEqual(['error', 'saved']));
  const latest = (await openStore()).read().state;
  expect(latest.pendingBills).toEqual([]);
  expect(latest.transactions).toMatchObject([{ occurrence, amount: 99.99 }]);
});

it('retains the pending bill on a failed save and posts exactly once after retry', async () => {
  const store = await openStore();
  await store.replace({ ...createBlankState(), recurrenceSeries: [createSeries('bill', dailyRule, billSource, at)] });
  const before = store.read().state;
  const occurrence = before.pendingBills[0].occurrence;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
    throw new DOMException('Disk full', 'QuotaExceededError');
  });
  store.update(s => confirmBill(s, occurrence.occurrenceKey, { amount: 10.01, date: toDateKey() }, Date.now()));
  await vi.waitFor(() => expect(store.read().status).toBe('error'));
  expect((await db.get('workspace', 'current'))?.state).toEqual(before);
  store.retry();
  await vi.waitFor(() => expect(store.read().status).toBe('saved'));
  const latest = (await openStore()).read().state;
  expect(latest.pendingBills).toEqual([]);
  expect(latest.transactions).toMatchObject([{ occurrence, amount: 10.01 }]);
});

it('rolls back a failed batch and resumes after reopening without losing history or the timer', async () => {
  const { current } = await initializeWorkspace(db, storage);
  const rule = { ...dailyRule, startDate: addDays(toDateKey(), -BATCH_SIZE - 2) };
  const series = createSeries('income', rule, { ...billSource, kind: 'income', postingMode: 'automatic' }, at);
  const timer = { ...new WorkspaceStore(db, current, null).read().timer, startedAtMs: at, runId: 'running' };
  const before = await commitWorkspace(db, current.revision, { ...createBlankState(), recurrenceSeries: [series] }, { timer });
  const store = await openStore();
  const put = IDBObjectStore.prototype.put;
  let writes = 0;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
    if (++writes === 2) throw new DOMException('Disk full', 'QuotaExceededError');
    return put.call(this, value, key);
  });
  store.catchUp();
  expect(store.read().catchingUp).toBe(true);
  await vi.waitFor(() => expect(store.read().status).toBe('error'));
  const checkpoint = await db.get('workspace', 'current');
  expect(checkpoint?.revision).toBe(before.revision + 1);
  expect(checkpoint?.state.transactions).toHaveLength(BATCH_SIZE);
  expect(checkpoint?.state.recurrenceSeries[0].nextDueDate).toBe(addDays(toDateKey(), -2));
  const next = await openStore();
  next.catchUp();
  next.update(s => ({ ...s, settings: { ...s.settings, name: 'During catch-up' } }));
  await vi.waitFor(() => expect(next.read().status).toBe('saved'));
  const latest = (await openStore()).read();
  expect(latest.timer).toEqual(timer);
  expect(latest.state.settings.name).toBe('During catch-up');
  expect(latest.state.transactions).toHaveLength(BATCH_SIZE + 3);
  expect(new Set(latest.state.transactions.map(t => t.date)).size).toBe(BATCH_SIZE + 3);
  expect(latest.state.recurrenceSeries[0].nextDueDate).toBe(addDays(toDateKey(), 1));
});

it('arbitrates simultaneous catch-up without duplicate records or a stale clean tab', async () => {
  const { current } = await initializeWorkspace(db, storage);
  const before = await commitWorkspace(db, current.revision, {
    ...createBlankState(), recurrenceSeries: [createSeries('work', dailyRule, taskSource, at), createSeries('bill', dailyRule, billSource, at)],
  });
  const [a, b] = await Promise.all([openStore(), openStore()]);
  a.catchUp();
  b.catchUp();
  await vi.waitFor(() => expect([a.read().status, b.read().status]).toEqual(['saved', 'saved']));
  expect(a.read().state).toEqual(b.read().state);
  expect(b.read().state.pendingBills).toHaveLength(1);
  expect(a.read().state.tasks).toHaveLength(1);
  expect((await db.get('workspace', 'current'))?.revision).toBe(before.revision + 1);
});

it('preserves a timer completion when another tab wins the catch-up transaction', async () => {
  const { current } = await initializeWorkspace(db, storage);
  const timer = { ...new WorkspaceStore(db, current, null).read().timer, startedAtMs: at, runId: 'running' };
  const state = { ...current.state, recurrenceSeries: [createSeries('work', dailyRule, taskSource, at)] };
  await commitWorkspace(db, current.revision, state, { timer });
  const [a, b] = await Promise.all([openStore(), openStore()]);
  const feedback = vi.fn();
  a.catchUp();
  b.dispatchTimer(expire, at + 1500000, feedback);
  await vi.waitFor(() => expect([a.read().status, b.read().status]).toEqual(['saved', 'saved']));
  const latest = (await openStore()).read();
  expect(latest.state.tasks).toHaveLength(state.tasks.length + 1);
  expect(latest.state.focusSessions).toHaveLength(state.focusSessions.length + 1);
  expect(latest.state.tasks.find(t => t.id === timer.taskId)?.focusedMin).toBe(state.tasks[0].focusedMin + 25);
  expect(feedback).toHaveBeenCalledOnce();
});
