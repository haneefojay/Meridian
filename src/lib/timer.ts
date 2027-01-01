import type { AppSettings, AppState, FocusSession } from '../types';
import { recordFocusSession } from './actions';
import { toDateKey } from './dates';

export type TimerMode = 'focus' | 'short' | 'long' | 'stopwatch';

// Only transition data is persisted. elapsedMs excludes the current running segment.
export interface TimerRuntime {
  mode: TimerMode;
  durationMs: number;
  elapsedMs: number;
  startedAtMs: number | null;
  runId: string | null;
  taskId: string | null;
  label: string;
}

export type TimerAction =
  | { type: 'toggle'; id: string }
  | { type: 'finish' | 'expire' | 'reset' }
  | { type: 'select'; mode: TimerMode; minutes?: number }
  | { type: 'link'; taskId: string | null }
  | { type: 'recover'; elapsedMs: number };

export interface TimerChange {
  state: AppState;
  timer: TimerRuntime;
  feedback?: { message: string; chime: boolean };
}

function duration(settings: AppSettings, mode: TimerMode) {
  if (mode === 'stopwatch') return 0;
  const minutes = mode === 'short' ? settings.shortBreakMinutes
    : mode === 'long' ? settings.longBreakMinutes : settings.focusMinutes;
  return Math.round(minutes * 60_000);
}

export function idleTimer(state: AppState, mode: TimerMode = 'focus',
  taskId: string | null = state.tasks.find(t => t.status !== 'done')?.id ?? null): TimerRuntime {
  return {
    mode, durationMs: duration(state.settings, mode), taskId, label: '',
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

function finish(state: AppState, timer: TimerRuntime, at: number): TimerChange {
  const task = state.tasks.find(t => t.id === timer.taskId)
    ?? state.archivedTasks.find(t => t.id === timer.taskId);
  const next = idleTimer(state, timer.mode, task?.status === 'done' ? null : task?.id ?? null);
  if (timer.mode === 'short' || timer.mode === 'long') {
    return { state, timer: next, feedback: { message: 'Break complete', chime: true } };
  }

  const ms = elapsed(timer, at);
  if (ms < 60_000) {
    return { state, timer: next, feedback: { message: 'Under one minute — no session logged', chime: false } };
  }
  const minutes = Math.round(ms / 60_000);
  const session = makeSession(`fs_${timer.runId}`, minutes, timer.label, task?.id ?? null, at);
  const updated = recordFocusSession(state, session);
  return {
    state: updated, timer: next,
    feedback: updated === state ? undefined : { message: `Logged ${minutes}m focus session`, chime: true },
  };
}

// Check the deadline first, including when the next callback is a user action.
export function transition(state: AppState, timer: TimerRuntime, action: TimerAction, now: number): TimerChange | null {
  if (action.type === 'recover') {
    if (timer.startedAtMs === null) return null;
    return { state, timer: { ...timer, elapsedMs: action.elapsedMs, startedAtMs: null } };
  }
  const end = deadline(timer);
  if (end !== null && now >= end) return finish(state, timer, end);

  switch (action.type) {
    case 'expire': return null;
    case 'finish': return timer.runId ? finish(state, timer, now) : null;
    case 'reset':
      return { state, timer: { ...timer, startedAtMs: null, elapsedMs: 0, runId: null, label: '' } };
    case 'select': {
      const next = idleTimer(state, action.mode, timer.taskId);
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
      const task = state.tasks.find(t => t.id === timer.taskId && t.status !== 'done');
      return {
        state,
        timer: {
          ...timer, startedAtMs: now, runId: action.id, taskId: task?.id ?? null,
          label: task?.title || 'Focus session',
        },
      };
    }
  }
}
