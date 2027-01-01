import { recordFocusSession } from './actions';
import { toDateKey } from './dates';
import { isDue } from './recurrence';
import { reconcileRecurrences } from './recurrenceActions';
import type { AppState } from '../types';
import { configuredDuration, idleTimer, transition, type TimerAction, type TimerChange, type TimerRuntime } from './timer';
import { checked, commitWorkspace, LEGACY_KEY, RevisionConflict, type Snapshot, type WorkspaceDB } from './workspaceDb';

type View = {
  state: AppState;
  timer: TimerRuntime;
  status: 'saved' | 'saving' | 'error';
  issue?: string;
  stale: boolean;
  replacing: boolean;
  catchingUp?: boolean;
  generation: number;
  legacyChange?: string;
};

export function describeError(error: unknown) {
  return error instanceof Error ? error.message : 'Local storage is unavailable.';
}

// React reads an optimistic draft. At most one transaction runs at a time.
// Changes made while it runs are coalesced into the next revision.
export class WorkspaceStore {
  readonly db: WorkspaceDB;
  private readonly original: string | null;
  private revision: number;
  private editRevision: number;
  private savedTimer: TimerRuntime;
  private savedSessionCount: number;
  private editsPending = 0;
  private feedback: Array<() => void> = [];
  private view: View;
  private listeners = new Set<() => void>();
  private channel?: BroadcastChannel;

  constructor(db: WorkspaceDB, current: Snapshot, original: string | null) {
    this.db = db;
    this.original = original;
    this.revision = current.revision;
    this.editRevision = current.editRevision ?? current.revision;
    this.savedTimer = current.timer ?? idleTimer(current.state);
    this.savedSessionCount = current.state.focusSessions.length;
    this.view = { state: current.state, timer: this.savedTimer, status: 'saved', stale: false, replacing: false, generation: 0 };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  read = () => this.view;

  private publish(change: Partial<View>) {
    this.view = { ...this.view, ...change };
    this.listeners.forEach(listener => listener());
  }

  private notify() {
    try { this.channel?.postMessage(this.revision); } catch { /* Visibility checks remain available. */ }
  }

  private checkRevision = async () => {
    try {
      const current = await this.db.get('workspace', 'current');
      if (this.view.status !== 'saved') return;
      if (!current) this.publish({ stale: true });
      else if (current.revision > this.revision) {
        if (current.editRevision === this.editRevision) this.followAutomatic(checked(current));
        else this.publish({ stale: true });
      }
    } catch (error) {
      this.publish({ issue: describeError(error), stale: true });
    }
  };

  private checkLegacy = () => {
    try {
      const raw = localStorage.getItem(LEGACY_KEY);
      if (raw !== null && raw !== this.original) this.publish({ legacyChange: raw });
    } catch { /* The database may still be accessible. */ }
  };

  watch = () => {
    try {
      this.channel = new BroadcastChannel('meridian-workspace');
      this.channel.onmessage = this.checkRevision;
    } catch { /* Check on visibility change instead. */ }
    let timeout: number;
    let day = toDateKey();
    const checkDay = () => {
      const now = new Date();
      const today = toDateKey(now);
      if (day !== today) {
        day = today;
        this.catchUp();
      }
      // Target local midnight and recheck for a changed clock or time zone.
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timeout = window.setTimeout(checkDay, Math.min(60_000, midnight.getTime() - now.getTime()));
    };
    const refresh = () => {
      this.checkLegacy();
      void this.checkRevision().then(this.catchUp);
    };
    checkDay();
    refresh();
    window.addEventListener('storage', this.checkLegacy);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      this.channel?.close();
      window.clearTimeout(timeout);
      window.removeEventListener('storage', this.checkLegacy);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('focus', refresh);
    };
  };

  catchUp = () => {
    const { state, timer, status, stale } = this.view;
    if (status !== 'saved' || stale) return;
    const next = reconcileRecurrences(state, Date.now());
    if (next !== state) this.enqueue(next, timer);
  };

  private remember(saved: Snapshot, timer = saved.timer ?? idleTimer(saved.state)) {
    this.revision = saved.revision;
    this.editRevision = saved.editRevision ?? saved.revision;
    this.savedTimer = timer;
    this.savedSessionCount = saved.state.focusSessions.length;
  }

  private followAutomatic(saved: Snapshot) {
    // A recurrence-only write in another tab can win while we start, pause
    // or finish a timer. Reapply only our new sessions to the winner's data
    // when both the timer and session history still match our starting point.
    const timer = saved.timer;
    if (timer && this.view.timer !== this.savedTimer &&
        saved.state.focusSessions.length === this.savedSessionCount &&
        (Object.keys(timer) as (keyof TimerRuntime)[]).every(key => timer[key] === this.savedTimer[key])) {
      const sessions = this.view.state.focusSessions.slice(this.savedSessionCount);
      this.remember(saved);
      this.publish({ state: sessions.reduce(recordFocusSession, saved.state) });
      void this.flush();
      return;
    }
    this.remember(saved);
    this.feedback = [];
    this.publish({ state: saved.state, timer: this.savedTimer, status: 'saved', issue: undefined, catchingUp: false });
    this.catchUp();
  }

  update = (action: (state: AppState) => AppState) => {
    if (this.view.replacing) return;
    const state = action(this.view.state);
    if (state === this.view.state) return;
    let timer = this.view.timer;
    if (!timer.runId && state.settings !== this.view.state.settings) {
      const durationMs = configuredDuration(state.settings, timer.mode);
      if (durationMs !== configuredDuration(this.view.state.settings, timer.mode)) {
        timer = { ...timer, durationMs };
      }
    }
    if (!state.settings.pomodoroEnabled && timer.completedFocus) {
      timer = { ...timer, completedFocus: 0 };
    }
    this.editsPending++;
    this.enqueue(state.recurrenceSeries === this.view.state.recurrenceSeries ? state : reconcileRecurrences(state, Date.now()), timer);
  };

  dispatchTimer(action: TimerAction, now: number, onSaved: (feedback: NonNullable<TimerChange['feedback']>) => void) {
    const { replacing, stale, state, timer } = this.view;
    if (replacing || stale) return;
    const change = transition(state, timer, action, now);
    if (!change) return;
    const { feedback } = change;
    if (feedback) this.feedback.push(() => onSaved(feedback));
    this.enqueue(change.state, change.timer);
  }

  private enqueue(state: AppState, timer: TimerRuntime) {
    if (this.view.status === 'saved') {
      const today = toDateKey();
      this.publish({ state, timer, status: 'saving', catchingUp: state.recurrenceSeries.some(s => isDue(s, today)) });
      void this.flush();
    } else {
      this.publish({ state, timer });
    }
  }

  retry = () => {
    if (this.view.status !== 'error' || this.view.stale) return;
    this.publish({ status: 'saving', issue: undefined });
    void this.flush();
  };

  private async flush() {
    try {
      for (;;) {
        const { state, timer } = this.view;
        const edits = this.editsPending;
        const count = this.feedback.length;
        const saved = await commitWorkspace(this.db, this.revision, state, { timer, automatic: edits === 0 });
        this.remember(saved, timer);
        this.editsPending -= edits;
        this.notify();
        for (const effect of this.feedback.splice(0, count)) {
          try { effect(); } catch { /* A blocked chime cannot undo a committed run. */ }
        }
        // Each successful batch is a restart point. Take any newer edits or
        // timer transitions from the live draft before advancing again.
        const next = reconcileRecurrences(this.view.state, Date.now());
        if (next !== this.view.state) this.publish({ state: next, catchingUp: true });
        if (state === this.view.state && timer === this.view.timer) break;
      }
      this.publish({ status: 'saved', catchingUp: false });
    } catch (error) {
      // Two tabs can observe zero simultaneously. Only the transaction winner
      // emits feedback. Never replace a draft that includes user edits.
      if (error instanceof RevisionConflict && !this.editsPending) {
        const current = await this.db.get('workspace', 'current').catch(() => undefined);
        if (current && current.editRevision === this.editRevision && !this.editsPending) {
          try { this.followAutomatic(checked(current)); return; } catch { /* Preserve the local copy. */ }
        }
      }
      this.publish({ status: 'error', catchingUp: false, issue: describeError(error), stale: error instanceof RevisionConflict });
    }
  }

  // A destructive replacement is never displayed optimistically. Remount the
  // workspace after success to invalidate previous undo closures and timer state.
  replace = async (state: AppState) => {
    if (this.view.status !== 'saved' || this.view.stale) throw new Error('Resolve pending changes first.');
    this.publish({ status: 'saving', replacing: true });
    try {
      const saved = await commitWorkspace(this.db, this.revision, reconcileRecurrences(state, Date.now()), { replace: true });
      this.remember(saved);
      this.publish({ status: 'saved', state: saved.state, timer: this.savedTimer, generation: this.view.generation + 1, replacing: false });
      this.notify();
      this.catchUp();
    } catch (error) {
      this.publish({ status: 'saved', replacing: false, stale: error instanceof RevisionConflict });
      throw error;
    }
  };
}
