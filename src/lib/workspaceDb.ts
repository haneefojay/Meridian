import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppState } from '../types';
import type { TimerRuntime } from './timer';
import { migrateWorkspace, parseBackup } from './migrations';
import { createSeedState } from './seed';
import { timerSchema, validateWorkspace } from './validation';

export const LEGACY_KEY = 'meridian_pwa_state_v1';
export const MARKER = 'meridian_indexeddb_initialized';
export const DB_NAME = 'meridian';

export interface Snapshot {
  revision: number;
  // Clean tabs can follow timer and recurrence writes without a reload.
  editRevision?: number;
  timer?: TimerRuntime;
  state: AppState;
}

interface MeridianDatabase extends DBSchema {
  workspace: { key: 'current' | 'previous'; value: Snapshot };
  migration: { key: 'original'; value: string | null };
}

export type WorkspaceDB = IDBPDatabase<MeridianDatabase>;

export function openWorkspaceDB() {
  return openDB<MeridianDatabase>(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore('workspace');
      db.createObjectStore('migration');
    },
    blocking(_current, _next, event) {
      (event.target as IDBDatabase).close();
    },
  });
}

export class RevisionConflict extends Error {
  constructor() {
    super('The workspace changed in another tab. Export your edits before reloading.');
  }
}

export function checked(snapshot: Snapshot): Snapshot {
  if (!Number.isSafeInteger(snapshot?.revision) || snapshot.revision < 1) {
    throw new Error('Invalid workspace revision.');
  }
  const { revision, editRevision = revision, timer } = snapshot;
  if (!Number.isSafeInteger(editRevision) || editRevision < 1 || editRevision > revision) {
    throw new Error('Invalid edit revision.');
  }
  return {
    revision, editRevision, state: validateWorkspace(snapshot.state),
    timer: timer === undefined ? undefined : timerSchema.parse(timer),
  };
}

// Serializing first-open checks with the write also covers concurrent first loads.
export async function initializeWorkspace(db: WorkspaceDB, storage: Pick<Storage, 'getItem' | 'setItem'>) {
  const tx = db.transaction(['workspace', 'migration'], 'readwrite');
  const workspace = tx.objectStore('workspace');
  const migration = tx.objectStore('migration');
  try {
    let snapshot = await workspace.get('current');
    let original = await migration.get('original');
    if (snapshot === undefined) {
      if (original !== undefined || storage.getItem(MARKER) !== null || await workspace.get('previous') !== undefined) {
        throw new Error('The active workspace is missing. Check your backups before restoring.');
      }
      original = storage.getItem(LEGACY_KEY);
      const state = original === null ? validateWorkspace(createSeedState()) : parseBackup(original);
      snapshot = { revision: 1, editRevision: 1, state };
      await migration.add(original, 'original');
      await workspace.add(snapshot, 'current');
      const copy = await workspace.get('current');
      if (JSON.stringify(copy) !== JSON.stringify(snapshot) || await migration.get('original') !== original) {
        throw new Error('Could not verify workspace migration.');
      }
    }
    if (original === undefined) throw new Error('Missing migration record.');
    const version: number = snapshot.state?.version;
    if (version !== 5) {
      if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 1) {
        throw new Error('Invalid workspace revision.');
      }
      // Fence off older clients and keep any in-flight v3 run at its original deadline.
      const timer = snapshot.timer === undefined ? undefined
        : timerSchema.parse(version === 3 ? { ...snapshot.timer, completedFocus: 0 } : snapshot.timer);
      const revision = snapshot.revision + 1;
      snapshot = { revision, editRevision: revision, timer, state: migrateWorkspace(snapshot.state) };
      await workspace.put(snapshot, 'current');
      const copy = await workspace.get('current');
      if (JSON.stringify(copy) !== JSON.stringify(snapshot)) throw new Error('Could not verify v5 migration.');
    }
    const current = checked(snapshot);
    await tx.done;
    // The database is authoritative even if the small loss-detection marker is blocked.
    try { storage.setItem(MARKER, '5'); } catch { /* Storage can be full or read-only. */ }
    return { current, original };
  } catch (error) {
    try { tx.abort(); } catch { /* May already be aborted by IndexedDB. */ }
    await tx.done.catch(() => {});
    throw error;
  }
}

export async function commitWorkspace(db: WorkspaceDB, expected: number, next: AppState,
  options: { replace?: boolean; timer?: TimerRuntime; automatic?: boolean } = {}) {
  const state = validateWorkspace(next);
  const tx = db.transaction('workspace', 'readwrite');
  try {
    const current = await tx.store.get('current');
    if (!current || current.revision !== expected) throw new RevisionConflict();
    if (!Number.isSafeInteger(expected + 1)) {
      throw new Error('Incompatible workspace. Reload Meridian.');
    }
    const verified = checked(current);
    if (options.replace) {
      await tx.store.put({ revision: expected, state: verified.state }, 'previous');
    }
    const revision = expected + 1;
    const snapshot: Snapshot = {
      revision, state,
      editRevision: options.automatic ? verified.editRevision : revision,
      timer: options.replace ? undefined : timerSchema.optional().parse(options.timer ?? verified.timer),
    };
    await tx.store.put(snapshot, 'current');
    await tx.done;
    return snapshot;
  } catch (error) {
    try { tx.abort(); } catch { /* Already aborted. */ }
    await tx.done.catch(() => {});
    throw error;
  }
}
