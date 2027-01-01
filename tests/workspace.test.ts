import 'fake-indexeddb/auto';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  commitWorkspace, DB_NAME, initializeWorkspace, LEGACY_KEY, MARKER,
  openWorkspaceDB, RevisionConflict, type WorkspaceDB,
} from '../src/lib/workspaceDb';
import { WorkspaceStore } from '../src/lib/workspaceStore';
import { createBlankState, createSeedState } from '../src/lib/seed';
import { legacyFixture } from './fixtures';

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
  expect(values.get(MARKER)).toBe('2');
  const blank = await commitWorkspace(db, 1, createBlankState(), true);
  values.set(LEGACY_KEY, 'changed in old tab');
  expect(await initializeWorkspace(db, storage)).toEqual({ current: blank, original: raw });
  expect(await db.get('workspace', 'previous')).toEqual(first.current);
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
  const future = { revision: 8, state: { ...createBlankState(), version: 3 as 2 } };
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
