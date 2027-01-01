import { describe, expect, it } from 'vitest';
import { migrateWorkspace, parseBackup } from '../src/lib/migrations';
import { createSyncCode, parseSyncCode } from '../src/lib/storage';
import { createBlankState, createSeedState } from '../src/lib/seed';
import {
  addTransaction, adjustManualGoalProgress, archiveCompletedTasks, recordFocusSession,
  restoreTasks, setTaskStatus, toggleHabitDay, updateTask,
} from '../src/lib/actions';
import { legacyFixture } from './fixtures';

describe('backup compatibility', () => {
  it('preserves v1 records and is idempotent across both transports', () => {
    const original = legacyFixture();
    const json = JSON.stringify(original);
    const current = parseBackup(json);
    expect(current).toEqual({ ...original, version: 4, initialized: true, archivedTasks: [] });
    expect(migrateWorkspace(current)).toEqual(current);
    expect(JSON.stringify(original)).toBe(json);
    const legacyCode = btoa(String.fromCharCode(...new TextEncoder().encode(json)));
    for (const code of [legacyCode, `MRD1:${legacyCode}`, createSyncCode(current)]) {
      expect(parseSyncCode(code)).toEqual(current);
    }
  });

  it('fills missing v1 collections with neutral defaults', () => {
    expect(migrateWorkspace({ version: 1, settings: {}, tasks: [] })).toEqual(createBlankState());
    expect(migrateWorkspace(createBlankState())).toEqual(createBlankState());
  });

  it.each([
    null, [], {}, { tasks: [] }, { version: 5 }, { version: 1, tasks: null },
    { ...legacyFixture(), settings: { currency: 'FAKE' } },
    { ...legacyFixture(), habits: [null] },
    { ...legacyFixture(), budgets: { Food: Infinity } },
    { ...legacyFixture(), checkins: { '2025-02-29': { mood: 4, intention: '' } } },
    { ...legacyFixture(), tasks: [legacyFixture().tasks[0], legacyFixture().tasks[0]] },
    { ...legacyFixture(), transactions: [{ ...legacyFixture().transactions[0], amount: -1 }] },
    { ...legacyFixture(), transactions: [{ ...legacyFixture().transactions[0], date: '2024-02-31' }] },
    { ...createBlankState(), notes: undefined },
    { ...createBlankState(), goals: [{}] },
  ])('rejects invalid data %#', value => {
    expect(() => migrateWorkspace(value)).toThrow();
  });

  it('rejects damaged transfer strings and JSON', () => {
    expect(() => parseSyncCode('MRD1:???')).toThrow();
    expect(() => parseSyncCode(btoa('{"version":9}'))).toThrow();
    expect(() => parseBackup('{')).toThrow();
  });
});

describe('shared actions', () => {
  it('timestamps transitions, preserves timestamps on edits and clears them on reopening', () => {
    const task = createSeedState().tasks[0];
    const done = setTaskStatus(task, 'done', 123);
    expect(done.completedAt).toBe(123);
    expect(setTaskStatus(done, 'done', 124)).toBe(done);
    const edited = updateTask({ ...createBlankState(), tasks: [done] }, task.id, { title: 'new', completedAt: 100 });
    expect(edited.tasks[0].completedAt).toBe(123);
    expect(updateTask(edited, task.id, { status: 'in_progress' }).tasks[0].completedAt).toBeNull();
    expect(setTaskStatus({ ...task, status: 'done' }, 'done').completedAt).toBeUndefined();
  });

  it('archives completed records once and restores them once, including after export', () => {
    const state = createSeedState();
    const archived = archiveCompletedTasks(archiveCompletedTasks(state));
    expect(archived.archivedTasks).toEqual(state.tasks.filter(t => t.status === 'done'));
    const ids = new Set(archived.archivedTasks.map(t => t.id));
    const restored = restoreTasks(parseSyncCode(createSyncCode(archived)), ids);
    expect(restoreTasks(restored, ids)).toEqual(restored);
    expect(restored.tasks).toHaveLength(state.tasks.length);
    expect(() => migrateWorkspace({ ...archived, tasks: state.tasks })).toThrow();
  });

  it('routes check-offs, manual progress, financial and focus records through immutable actions', () => {
    const state = createSeedState();
    const day = '2024-02-29';
    const toggled = toggleHabitDay(state, 'h1', day);
    expect(toggled.habits[0].history[day]).toBe(true);
    expect(toggleHabitDay(toggled, 'h1', day).habits[0].history[day]).toBe(false);
    expect(adjustManualGoalProgress(state, state.goals[0].id, -1e9).goals[0].current).toBe(0);
    const tx = { ...state.transactions[0], id: 'new' };
    const posted = addTransaction(state, tx);
    expect(addTransaction(posted, tx)).toBe(posted);
    const session = { ...state.focusSessions[0], id: 'new', taskId: state.tasks[0].id };
    const logged = recordFocusSession(state, session);
    expect(recordFocusSession(logged, session)).toBe(logged);
    expect(logged.tasks[0].focusedMin).toBe(state.tasks[0].focusedMin + session.minutes);
  });
});
