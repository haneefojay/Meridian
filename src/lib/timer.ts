import type { AppSettings, AppState, FocusSession } from '../types';
import { recordFocusSession } from './actions';
import { toDateKey } from './dates';

export type TimerMode = 'focus' | 'short' | 'long' | 'stopwatch';

// Only transition data is persisted. elapsedMs excludes the current running segment.
export interface TimerRuntime {
  mode: TimerMode;
  completedFocus: number;
  durationMs: number;
  elapsedMs: number;
  startedAtMs: number | null;
  runId: string | null;
  taskId: string | null;
  label: string;
}

export type TimerAction =
  | { type: 'toggle'; id: string }
  | { type: 'expire'; autoFocusId?: string }
  | { type: 'finish' | 'reset' }
  | { type: 'select'; mode: TimerMode; minutes?: number }
  | { type: 'link'; taskId: string | null }
  | { type: 'recover'; elapsedMs: number };

export interface TimerAlert {
  runId: string;
  title: string;
  body: string;
}

export interface TimerChange {
  state: AppState;
  timer: TimerRuntime;
  feedback?: { message: string; chime: boolean; alert?: TimerAlert };
}

export function configuredDuration(settings: AppSettings, mode: TimerMode) {
  if (mode === 'stopwatch') return 0;
  const minutes = mode === 'short' ? settings.shortBreakMinutes
    : mode === 'long' ? settings.longBreakMinutes : settings.focusMinutes;
  return Math.round(minutes * 60_000);
}

export function idleTimer(state: AppState, mode: TimerMode = 'focus',
  taskId: string | null = state.tasks.find(t => t.status !== 'done')?.id ?? null): TimerRuntime {
  return {
    mode, completedFocus: 0, durationMs: configuredDuration(state.settings, mode), taskId, label: '',
    elapsedMs: 0, startedAtMs: null, runId: null,
  };
}

export function deadline(timer: TimerRuntime) {
  return timer.startedAtMs === null || timer.mode === 'stopwatch' ? null
    : timer.startedAtMs + (timer.durationMs - timer.elapsedMs);
}

export function elapsed(timer: TimerRuntime, now: number) {
  return timer.elapsedMs + (timer.startedAtMs === null ? 0 : Math.max(0, now - timer.startedAtMs));
}

export function clockDisplay(timer: TimerRuntime, now: number) {
  const ms = elapsed(timer, now);
  return {
    running: timer.startedAtMs !== null,
    elapsedSec: Math.floor(ms / 1000),
    remainingSec: Math.max(0, Math.ceil((timer.durationMs - ms) / 1000)),
    totalSec: timer.durationMs / 1000,
  };
}

export function makeSession(id: string, minutes: number, label: string, taskId: string | null, at: number): FocusSession {
  const date = new Date(at);
  return {
    id, minutes, label, taskId, date: toDateKey(date), completedAtMs: at,
    completedAt: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

function start(state: AppState, timer: TimerRuntime, id: string, at: number): TimerRuntime {
  const task = state.tasks.find(t => t.id === timer.taskId && t.status !== 'done');
  return {
    ...timer, startedAtMs: at, runId: id, taskId: task?.id ?? null,
    label: task?.title || 'Focus session',
  };
}

function nextFocus(state: AppState, timer: TimerRuntime): TimerRuntime {
  return { ...idleTimer(state, 'focus', timer.taskId), completedFocus: timer.completedFocus % 4 };
}

// A delayed callback may consume the entire break. It must never invent more work.
function afterFocus(state: AppState, previous: TimerRuntime, at: number, now: number): TimerRuntime {
  const completedFocus = previous.completedFocus + 1;
  const mode = completedFocus === 4 ? 'long' : 'short';
  const next = { ...idleTimer(state, mode, previous.taskId), completedFocus };
  if (!state.settings.autoStartBreaks) return next;
  if (now >= at + next.durationMs) return nextFocus(state, next);
  return start(state, next, `break_${previous.runId}`, at);
}

function finish(state: AppState, timer: TimerRuntime, at: number, now: number, autoFocusId?: string): TimerChange {
  const task = state.tasks.find(t => t.id === timer.taskId)
    ?? state.archivedTasks.find(t => t.id === timer.taskId);
  const next = idleTimer(state, timer.mode, task?.status === 'done' ? null : task?.id ?? null);
  next.completedFocus = timer.completedFocus;
  const natural = deadline(timer) === at;
  const { pomodoroEnabled, autoStartFocus } = state.settings;

  if (timer.mode === 'short' || timer.mode === 'long') {
    const ready = pomodoroEnabled ? nextFocus(state, next) : next;
    if (!natural) return { state, timer: ready };
    const following = pomodoroEnabled && autoStartFocus && autoFocusId && now - at <= 5000
      ? start(state, ready, autoFocusId, at) : ready;
    return {
      state, timer: following,
      feedback: {
        message: 'Break complete', chime: true,
        alert: { runId: timer.runId!, title: 'Break complete', body: 'Open Meridian to continue.' },
      },
    };
  }

  const ms = elapsed(timer, at);
  if (ms < 60_000) {
    return { state, timer: next, feedback: { message: 'Under one minute — no session logged', chime: false } };
  }
  const minutes = Math.round(ms / 60_000);
  const session = makeSession(`fs_${timer.runId}`, minutes, timer.label, task?.id ?? null, at);
  const updated = recordFocusSession(state, session);
  if (updated === state) return { state, timer: next };

  const following = natural && pomodoroEnabled
    ? afterFocus(updated, { ...timer, taskId: next.taskId }, at, now) : next;
  const rest = following.mode === 'long' ? 'Long break' : 'Short break';
  const body = following.mode === 'focus' ? 'Your session has been logged.'
    : `${rest} ${following.runId ? 'started' : 'ready'}.`;
  return {
    state: updated, timer: following,
    feedback: {
      message: `Logged ${minutes}m focus session`, chime: true,
      alert: natural ? { runId: timer.runId!, title: 'Focus complete', body } : undefined,
    },
  };
}

// Check the deadline first, including when the next callback is a user action.
export function transition(state: AppState, timer: TimerRuntime, action: TimerAction, now: number): TimerChange | null {
  if (action.type === 'recover') {
    if (timer.startedAtMs === null) return null;
    return { state, timer: { ...timer, elapsedMs: action.elapsedMs, startedAtMs: null } };
  }
  const end = deadline(timer);
  if (end !== null && now >= end) return finish(state, timer, end, now, action.type === 'expire' ? action.autoFocusId : undefined);

  switch (action.type) {
    case 'expire': return null;
    case 'finish': {
      const canSkip = state.settings.pomodoroEnabled && (timer.mode === 'short' || timer.mode === 'long');
      return timer.runId || canSkip ? finish(state, timer, now, now) : null;
    }
    case 'reset':
      return { state, timer: { ...timer, startedAtMs: null, elapsedMs: 0, runId: null, label: '' } };
    case 'select': {
      const next = idleTimer(state, action.mode, timer.taskId);
      next.completedFocus = timer.completedFocus % 4;
      if (action.minutes !== undefined) next.durationMs = action.minutes * 60_000;
      return { state, timer: next };
    }
    case 'link':
      return timer.runId ? null : { state, timer: { ...timer, taskId: action.taskId } };
    case 'toggle': {
      if (timer.startedAtMs !== null) {
        return { state, timer: { ...timer, elapsedMs: elapsed(timer, now), startedAtMs: null } };
      }
      if (timer.runId) return { state, timer: { ...timer, startedAtMs: now } };
      return { state, timer: start(state, timer, action.id, now) };
    }
  }
}
