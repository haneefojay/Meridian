import { useEffect, useState, useSyncExternalStore } from 'react';
import App from './App';
import { downloadFile } from './lib/dates';
import { initializeWorkspace, LEGACY_KEY, openWorkspaceDB, type WorkspaceDB } from './lib/workspaceDb';
import { describeError, WorkspaceStore } from './lib/workspaceStore';

type Backup = { name: string; data: string };
type Startup = { store: WorkspaceStore } | { error: string; backups: Backup[] };

const download = (name: string, data: string) => downloadFile(`meridian-${name}.json`, data, 'application/json');

async function start(): Promise<Startup> {
  let db: WorkspaceDB | undefined;
  try {
    db = await openWorkspaceDB();
    const { current, original } = await initializeWorkspace(db, localStorage);
    const store = new WorkspaceStore(db, current, original);
    store.catchUp();
    return { store };
  } catch (error) {
    const backups: Backup[] = [];
    try {
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy !== null) backups.push({ name: 'legacy', data: legacy });
    } catch { /* Browser storage may be blocked. */ }
    if (db) {
      for (const name of ['current', 'previous'] as const) {
        const raw = await db.get('workspace', name).catch(() => undefined);
        if (raw !== undefined) backups.push({ name, data: JSON.stringify(raw?.state ?? raw) });
      }
      const original = await db.get('migration', 'original').catch(() => null);
      if (original != null) backups.push({ name: 'original', data: original });
      db.close();
    }
    return { error: describeError(error), backups };
  }
}

export default function Workspace() {
  const [startup, setStartup] = useState<Startup>();
  useEffect(() => {
    let active = true;
    let store: WorkspaceStore | undefined;
    void start().then(result => {
      if ('store' in result) store = result.store;
      if (active) setStartup(result);
      else store?.db.close();
    });
    return () => { active = false; store?.db.close(); };
  }, []);
  if (!startup) return <main className="storage-panel" role="status">Opening Meridian…</main>;
  if ('error' in startup) return (
    <main className="storage-panel stack-md" role="alert">
      <h1>Workspace recovery</h1>
      <p>{startup.error}</p>
      <p>Meridian couldn’t safely open this workspace. Export available copies before making changes.
        Check browser storage access and free space, then retry.</p>
      {startup.backups.map(b => <button key={b.name} className="btn btn-secondary"
        onClick={() => download(b.name, b.data)}>Export {b.name} data</button>)}
      <button className="btn btn-primary" onClick={() => location.reload()}>Retry</button>
    </main>
  );
  return <Connected store={startup.store} />;
}

function Connected({ store }: { store: WorkspaceStore }) {
  const view = useSyncExternalStore(store.subscribe, store.read);
  const { state, status, stale, legacyChange } = view;
  const [dismissed, setDismissed] = useState<string>();
  useEffect(() => store.watch(), [store]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (store.read().status !== 'saved') {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [store]);

  return <>
    <App key={view.generation} store={store} state={state} saveStatus={status} />
    {view.catchingUp && <div className="storage-overlay" role="status">Catching up on recurring entries…</div>}
    {view.replacing && <div className="storage-overlay" role="status">Replacing workspace…</div>}
    {(status === 'error' || stale) ? (
      <aside role="alert" className="storage-warning">
        <span>{status === 'error' && <strong>Changes not saved. </strong>}
          {view.issue || 'Another tab updated Meridian. Reload to use its changes.'}</span>
        <button className="btn btn-secondary" onClick={() => download('draft', JSON.stringify(state))}>Export draft</button>
        {stale ? <button className="btn btn-primary" onClick={() => location.reload()}>Reload</button>
          : <button className="btn btn-primary" onClick={store.retry}>Retry save</button>}
      </aside>
    ) : legacyChange !== undefined && legacyChange !== dismissed && (
      <aside role="alert" className="storage-warning">
        An older version changed its copy of your data. Close the old tab and export its changes for review.
        <button className="btn btn-secondary" onClick={() => download('legacy-changes', legacyChange)}>Export old copy</button>
        <button className="btn btn-secondary" onClick={() => setDismissed(legacyChange)}>Dismiss</button>
      </aside>
    )}
  </>;
}
