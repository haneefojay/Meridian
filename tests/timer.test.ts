import { previousWorkspace } from './fixtures';
import { describe, expect, it } from 'vitest';
import { clockDisplay, deadline, idleTimer, transition, type TimerChange, type TimerAction, type TimerMode } from '../src/lib/timer';
import { createSeedState } from '../src/lib/seed';
import { createSyncCode, parseSyncCode } from '../src/lib/storage';
import { migrateWorkspace } from '../src/lib/migrations';
import { toDateKey } from '../src/lib/dates';

const minute = 60_000;
const startAt = new Date(2026, 5, 1, 23, 30).getTime();
const toggle = { type: 'toggle', id: 'first' } as const;

function step({ state, timer }: TimerChange, action: TimerAction, offset: number) {
  return transition(state, timer, action, startAt + offset)!;
}

function running(mode: TimerMode = 'focus') {
  const state = createSeedState();
  return step({ state, timer: idleTimer(state, mode) }, toggle, 0);
}

describe('Focus timestamps', () => {
  it('derives seconds from a deadline and rounds partial countdown seconds up', () => {
    const { timer } = running();
    expect(deadline(timer)).toBe(startAt + 25 * minute);
    expect(clockDisplay(timer, startAt + 10 * minute + 999).remainingSec).toBe(900);
    expect(clockDisplay(timer, startAt + 10 * minute + 1000).remainingSec).toBe(899);
    expect(clockDisplay(timer, startAt + 100 * minute).remainingSec).toBe(0);
  });

  it('excludes pauses and preserves milliseconds, the original ID, duration and task', () => {
    const paused = step(running(), toggle, 10 * minute + 543);
    paused.state.settings.focusMinutes = 45;
    expect(deadline(paused.timer)).toBeNull();
    expect(clockDisplay(paused.timer, startAt + 90 * minute).remainingSec).toBe(900);
    const resumed = step(paused, { type: 'toggle', id: 'unused' }, 100 * minute);
    expect(resumed.timer.runId).toBe('first');
    expect(deadline(resumed.timer)).toBe(startAt + 115 * minute - 543);
    expect(step(resumed, { type: 'link', taskId: 't2' }, 101 * minute)).toBeNull();
    const done = step(resumed, { type: 'expire' }, 116 * minute);
    expect(done.state.focusSessions.at(-1)).toMatchObject({ minutes: 25, taskId: 't1', id: 'fs_first' });
    expect(done.timer).toMatchObject({ mode: 'short', startedAtMs: startAt + 115 * minute - 543 });
    const ready = step(done, { type: 'expire' }, 121 * minute);
    expect(ready.timer).toMatchObject({ mode: 'focus', durationMs: 45 * minute, runId: null });
  });

  it('logs one session on the deadline day after a long suspension, even on a competing action', () => {
    const run = running();
    expect(step(run, { type: 'expire' }, 25 * minute - 1)).toBeNull();
    const done = step(run, { type: 'reset' }, 180 * minute);
    expect(done.state.focusSessions.at(-1)).toMatchObject({
      date: toDateKey(new Date(startAt)), completedAtMs: startAt + 25 * minute, minutes: 25,
    });
    expect(done.state.tasks[0].focusedMin).toBe(run.state.tasks[0].focusedMin + 25);
    expect(step(done, { type: 'expire' }, 181 * minute)).toBeNull();
    expect(step(done, { type: 'finish' }, 182 * minute)).toBeNull();
    const replay = step({ ...run, state: done.state }, { type: 'expire' }, 190 * minute);
    expect(replay.state).toBe(done.state);
    expect(replay.feedback).toBeUndefined();
    expect(parseSyncCode(createSyncCode(done.state))).toEqual(done.state);
  });

  it('credits a linked task archived while the timer was running', () => {
    const run = running();
    const [task, ...tasks] = run.state.tasks;
    const state = { ...run.state, tasks, archivedTasks: [{ ...task, status: 'done' as const }] };
    const done = step({ ...run, state }, { type: 'expire' }, 25 * minute);
    expect(done.state.archivedTasks[0].focusedMin).toBe(task.focusedMin + 25);
    expect(done.state.focusSessions.at(-1)?.taskId).toBe(task.id);
    expect(done.timer.taskId).toBeNull();
  });

  it('uses the captured task name without crediting a deleted task', () => {
    const run = running();
    const [task, ...tasks] = run.state.tasks;
    const done = step({ ...run, state: { ...run.state, tasks } }, { type: 'finish' }, 8 * minute);
    expect(done.state.focusSessions.at(-1)).toMatchObject({ label: task.title, taskId: null, minutes: 8 });
    expect(done.state.tasks).toEqual(tasks);
  });

  it.each(['short', 'long'] as const)('never logs a %s break', mode => {
    const run = running(mode);
    const done = step(run, { type: 'expire' }, 30 * minute);
    expect(done.state).toBe(run.state);
    expect(done.timer.runId).toBeNull();
  });

  it('discards resets and sub-minute finishes instead of crediting a whole interval', () => {
    const run = running();
    expect(step(run, { type: 'finish' }, 59999).state).toBe(run.state);
    const reset = step(run, { type: 'reset' }, 2 * minute);
    expect(reset.timer).toEqual(idleTimer(run.state));
    expect(reset.state).toBe(run.state);
    const early = step(step(run, toggle, 5 * minute), { type: 'finish' }, 12 * minute);
    expect(early.state.focusSessions.at(-1)?.minutes).toBe(5);
  });

  it('accumulates Flow only while running and never auto-finishes it', () => {
    const paused = step(running('stopwatch'), toggle, minute + 750);
    const resumed = step(paused, toggle, 20 * minute);
    expect(deadline(resumed.timer)).toBeNull();
    expect(clockDisplay(resumed.timer, startAt + 21 * minute + 250).elapsedSec).toBe(121);
    expect(step(resumed, { type: 'expire' }, 200 * minute)).toBeNull();
    expect(step(resumed, { type: 'finish' }, 22 * minute).state.focusSessions.at(-1)?.minutes).toBe(3);
  });

  it('keeps v2 history unchanged without synthesizing timestamps', () => {
    const state = createSeedState();
    expect(migrateWorkspace({ ...previousWorkspace(state), version: 2 })).toEqual(state);
  });
});

describe('Pomodoro cycles', () => {
  it('takes three short breaks and one long break, then starts a fresh cycle', () => {
    let run = running();
    run.state.settings.autoStartFocus = true;
    const before = run.state;
    let offset = 0;
    for (let count = 1; count <= 4; count++) {
      offset += 25 * minute;
      const rest = step(run, { type: 'expire' }, offset + 300);
      const long = count === 4;
      expect(rest.timer).toMatchObject({
        mode: long ? 'long' : 'short', completedFocus: count,
        durationMs: (long ? 15 : 5) * minute, startedAtMs: startAt + offset,
      });
      expect(rest.feedback?.alert?.runId).toBe(run.timer.runId);
      offset += rest.timer.durationMs;
      run = step(rest, { type: 'expire', autoFocusId: 'next-' + count }, offset + 123);
      expect(run.timer).toMatchObject({
        mode: 'focus', completedFocus: count % 4, taskId: 't1', runId: 'next-' + count,
        startedAtMs: startAt + offset,
      });
      expect(run.state.focusSessions).toHaveLength(before.focusSessions.length + count);
      expect(run.state.tasks[0].focusedMin).toBe(before.tasks[0].focusedMin + 25 * count);
    }
  });

  it('starts breaks by default and waits for the user before the next Focus', () => {
    const rest = step(running(), { type: 'expire' }, 25 * minute);
    expect(rest.timer.startedAtMs).toBe(startAt + 25 * minute);
    const ready = step(rest, { type: 'expire', autoFocusId: 'ignored' }, 30 * minute);
    expect(ready.timer).toMatchObject({ mode: 'focus', completedFocus: 1, runId: null });
    expect(ready.feedback?.alert?.runId).toBe(rest.timer.runId);
  });

  it('supports manual break starts and skipping a running or waiting break', () => {
    const run = running();
    run.state.settings.autoStartBreaks = false;
    run.state.settings.autoStartFocus = true;
    const waiting = step(run, { type: 'expire' }, 25 * minute);
    expect(waiting.timer).toMatchObject({ mode: 'short', completedFocus: 1, runId: null });
    const started = step(waiting, { type: 'toggle', id: 'rest' }, 26 * minute);
    for (const phase of [waiting, started]) {
      const ready = step(phase, { type: 'finish' }, 27 * minute);
      expect(ready.timer).toMatchObject({ mode: 'focus', completedFocus: 1, runId: null });
      expect(ready.state).toBe(waiting.state);
      expect(ready.feedback).toBeUndefined();
    }
  });

  it('leaves cycles disabled for users who select independent timers', () => {
    const run = running();
    run.state.settings.pomodoroEnabled = false;
    const done = step(run, { type: 'expire' }, 25 * minute);
    expect(done.timer).toEqual(idleTimer(run.state));
    expect(done.feedback?.alert?.title).toBe('Focus complete');
  });

  it('never manufactures a Focus interval on reload, hidden expiry or long gaps', () => {
    const run = running();
    run.state.settings.autoStartFocus = true;
    const rest = step(run, { type: 'expire' }, 27 * minute);
    expect(deadline(rest.timer)).toBe(startAt + 30 * minute);
    for (const ready of [
      step(run, { type: 'expire', autoFocusId: 'never' }, 180 * minute),
      step(rest, { type: 'expire', autoFocusId: 'never' }, 180 * minute),
      step(rest, { type: 'expire' }, 30 * minute),
    ]) {
      expect(ready.timer).toMatchObject({ mode: 'focus', startedAtMs: null, runId: null, completedFocus: 1 });
      expect(ready.state.focusSessions).toHaveLength(run.state.focusSessions.length + 1);
    }
  });

  it('keeps completed work through early finishes, Flow, resets and changes of preset', () => {
    const run = running();
    run.timer.completedFocus = 2;
    const early = step(run, { type: 'finish' }, 6 * minute);
    const reset = step(run, { type: 'reset' }, 6 * minute);
    const preset = step(reset, { type: 'select', mode: 'focus', minutes: 45 }, 7 * minute);
    const flow = step(preset, { type: 'select', mode: 'stopwatch' }, 7 * minute);
    const done = step(step(flow, toggle, 7 * minute), { type: 'finish' }, 10 * minute);
    for (const phase of [early, reset, preset, flow, done]) {
      expect(phase.timer.completedFocus).toBe(2);
      expect(phase.feedback?.alert).toBeUndefined();
    }
  });
});
