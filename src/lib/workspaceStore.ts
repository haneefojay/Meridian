import type { AppState } from '../types';
import { commitWorkspace, LEGACY_KEY, RevisionConflict, type Snapshot, type WorkspaceDB } from './workspaceDb';

type View = {
  state: AppState;
  status: 'saved' | 'saving' | 'error';
  issue?: string;
  stale: boolean;
  replacing: boolean;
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
  private view: View;
  private listeners = new Set<() => void>();
  private channel?: BroadcastChannel;

  constructor(db: WorkspaceDB, current: Snapshot, original: string | null) {
    this.db = db;
    this.original = original;
    this.revision = current.revision;
    this.view = { state: current.state, status: 'saved', stale: false, replacing: false, generation: 0 };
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
      if (!current || (current.revision > this.revision && this.view.status !== 'saving')) {
        this.publish({ stale: true });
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
    const refresh = () => {
      this.checkLegacy();
      void this.checkRevision();
    };
    refresh();
    window.addEventListener('storage', this.checkLegacy);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      this.channel?.close();
      window.removeEventListener('storage', this.checkLegacy);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  };

  update = (action: (state: AppState) => AppState) => {
    if (this.view.replacing) return;
    const state = action(this.view.state);
    if (state === this.view.state) return;
    if (this.view.status === 'saved') {
      this.publish({ state, status: 'saving' });
      void this.flush();
    } else {
      this.publish({ state });
    }
  };

  retry = () => {
    if (this.view.status !== 'error' || this.view.stale) return;
    this.publish({ status: 'saving', issue: undefined });
    void this.flush();
  };

  private async flush() {
    try {
      for (;;) {
        const draft = this.view.state;
        const saved = await commitWorkspace(this.db, this.revision, draft);
        this.revision = saved.revision;
        this.notify();
        if (draft === this.view.state) break;
      }
      this.publish({ status: 'saved' });
    } catch (error) {
      this.publish({ status: 'error', issue: describeError(error), stale: error instanceof RevisionConflict });
    }
  }

  // A destructive replacement is never displayed optimistically. Remount the
  // workspace after success to invalidate previous undo closures and timer state.
  replace = async (state: AppState) => {
    if (this.view.status !== 'saved' || this.view.stale) throw new Error('Resolve pending changes first.');
    this.publish({ status: 'saving', replacing: true });
    try {
      const saved = await commitWorkspace(this.db, this.revision, state, true);
      this.revision = saved.revision;
      this.publish({ status: 'saved', state: saved.state, generation: this.view.generation + 1, replacing: false });
      this.notify();
    } catch (error) {
      this.publish({ status: 'saved', replacing: false, stale: error instanceof RevisionConflict });
      throw error;
    }
  };
}
