import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppState } from '../types';
import { parseBackup } from './migrations';
import { createSeedState } from './seed';
import { validateWorkspace } from './validation';

export const LEGACY_KEY = 'meridian_pwa_state_v1';
export const MARKER = 'meridian_indexeddb_initialized';
export const DB_NAME = 'meridian';

export interface Snapshot {
  revision: number;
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

function checked(snapshot: Snapshot): Snapshot {
  if (!Number.isSafeInteger(snapshot?.revision) || snapshot.revision < 1) {
    throw new Error('Invalid workspace revision.');
  }
  return { revision: snapshot.revision, state: validateWorkspace(snapshot.state) };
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
      snapshot = { revision: 1, state };
      await migration.add(original, 'original');
      await workspace.add(snapshot, 'current');
      const copy = await workspace.get('current');
      if (JSON.stringify(copy) !== JSON.stringify(snapshot) || await migration.get('original') !== original) {
        throw new Error('Could not verify workspace migration.');
      }
    }
    if (original === undefined) throw new Error('Missing migration record.');
    const current = checked(snapshot);
    await tx.done;
    // The database is authoritative even if the small loss-detection marker is blocked.
    try { storage.setItem(MARKER, '2'); } catch { /* Storage can be full or read-only. */ }
    return { current, original };
  } catch (error) {
    try { tx.abort(); } catch { /* May already be aborted by IndexedDB. */ }
    await tx.done.catch(() => {});
    throw error;
  }
}

export async function commitWorkspace(db: WorkspaceDB, expected: number, next: AppState, replace = false) {
  const state = validateWorkspace(next);
  const tx = db.transaction('workspace', 'readwrite');
  try {
    const current = await tx.store.get('current');
    if (!current || current.revision !== expected) throw new RevisionConflict();
    if (!Number.isSafeInteger(expected + 1)) {
      throw new Error('Incompatible workspace. Reload Meridian.');
    }
    const verified = checked(current);
    if (replace) await tx.store.put(verified, 'previous');
    const snapshot = { revision: expected + 1, state };
    await tx.store.put(snapshot, 'current');
    await tx.done;
    return snapshot;
  } catch (error) {
    try { tx.abort(); } catch { /* Already aborted. */ }
    await tx.done.catch(() => {});
    throw error;
  }
}
