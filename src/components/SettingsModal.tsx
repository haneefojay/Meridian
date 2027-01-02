import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, Upload, X } from 'lucide-react';
import type { AppSettings, AppState, CurrencyCode, ThemePref } from '../types';
import { CURRENCIES, downloadFile, toDateKey } from '../lib/dates';
import { createSyncCode, parseSyncCode } from '../lib/storage';
import { createBlankState, createSeedState } from '../lib/seed';
import { parseBackup } from '../lib/migrations';
import { TimerOptions } from './TimerOptions';
import { describeError } from '../lib/workspaceStore';

interface SettingsModalProps {
  state: AppState;
  onClose: () => void;
  onUpdateSettings: (next: AppSettings) => void;
  onReplaceState: (next: AppState) => Promise<void>;
  getPrevious: () => Promise<AppState | undefined>;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  state,
  onClose,
  onUpdateSettings,
  onReplaceState,
  getPrevious,
  canInstallPwa,
  onInstallPwa,
}) => {
  const [name, setName] = useState(state.settings.name);
  const [currency, setCurrency] = useState<CurrencyCode>(state.settings.currency);
  const [theme, setTheme] = useState<ThemePref>(state.settings.theme);
  const [dailyFocusGoal, setDailyFocusGoal] = useState(state.settings.dailyFocusGoal);
  const [focusMinutes, setFocusMinutes] = useState(state.settings.focusMinutes);
  const [timerSettings, setTimerSettings] = useState(state.settings);
  const [soundEnabled, setSoundEnabled] = useState(state.settings.soundEnabled);
  const [copied, setCopied] = useState(false);
  const [syncInput, setSyncInput] = useState('');
  const [syncError, setSyncError] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      ...timerSettings,
      name: name.trim() || 'Friend',
      currency,
      theme,
      dailyFocusGoal: Math.max(15, Math.min(600, Number(dailyFocusGoal) || 120)),
      focusMinutes: Math.max(5, Math.min(120, Number(focusMinutes) || 25)),
      soundEnabled,
    });
    onClose();
  };

  const handleCopySync = async () => {
    try {
      await navigator.clipboard.writeText(createSyncCode(state));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setSyncError('Could not access clipboard. Use JSON export instead.');
    }
  };

  const replace = async (source: string, load: () => AppState | Promise<AppState>) => {
    setSyncError('');
    try {
      const next = await load();
      const summary = [
        `${next.tasks.length} tasks, ${next.archivedTasks.length} archived, ${next.habits.length} habits`,
        `${next.focusSessions.length} focus sessions, ${next.notes.length} notes, ${next.goals.length} goals`,
        `${next.transactions.length} transactions, ${Object.keys(next.budgets).length} budgets, ${Object.keys(next.checkins).length} check-ins`,
        ...(next.recurrenceSeries.length ? [
          `${next.recurrenceSeries.length} recurring series, ${next.pendingBills.length} pending payments`,
          'Due entries will be generated, including any automatic transactions.',
        ] : []),
      ].join('\n');
      if (!window.confirm(`${source}\n${summary}\n\nReplace this workspace and stop any active timer? Only the most recent pre-replacement copy is kept locally. Export older copies first.`)) return;
      await onReplaceState(next);
      onClose();
    } catch (error) {
      setSyncError(`Workspace unchanged. ${describeError(error)}`);
    }
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void replace('Import JSON', async () => parseBackup(await file.text()));
  };

  const exportPrevious = async () => {
    setSyncError('');
    try {
      const previous = await getPrevious();
      if (!previous) throw new Error('No previous replacement backup is available.');
      downloadFile('meridian-previous.json', JSON.stringify(previous, null, 2), 'application/json');
    } catch (error) {
      setSyncError(describeError(error));
    }
  };

  return (
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel" style={{ maxWidth: 510 }} role="dialog" aria-modal="true" aria-label="Settings">
        <div className="modal-header">
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Settings & Sync</h3>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body stack-lg">
          <form onSubmit={handleSave} className="stack-md">
            <div>
              <label className="label">Appearance</label>
              <div className="segmented" style={{ width: '100%' }}>
                {(['system', 'light', 'dark'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`seg-btn ${theme === t ? 'active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center', textTransform: 'capitalize' }}
                    onClick={() => setTheme(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              <div>
                <label className="label">Your name</label>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="workspace-currency">Currency</label>
                <select id="workspace-currency" className="select" value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
                  {Object.entries(CURRENCIES).map(([code, cfg]) => (
                    <option key={code} value={code}>{cfg.label}</option>
                  ))}
                </select>
                {currency !== state.settings.currency && <div className="schedule-hint" role="status">
                  This changes the currency label for all entries and schedules. Amounts stay the same.
                </div>}
              </div>
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              <div>
                <label className="label">Daily focus goal (min)</label>
                <input
                  className="input tabular"
                  type="number"
                  min={15}
                  max={600}
                  value={dailyFocusGoal}
                  onChange={(e) => setDailyFocusGoal(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="label">Focus block (min)</label>
                <input
                  className="input tabular"
                  type="number"
                  min={5}
                  max={120}
                  value={focusMinutes}
                  onChange={(e) => setFocusMinutes(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              {(['shortBreakMinutes', 'longBreakMinutes'] as const).map(key => (
                <div key={key}>
                  <label className="label" htmlFor={key}>{key === 'shortBreakMinutes' ? 'Short' : 'Long'} break (min)</label>
                  <input id={key} className="input tabular" type="number" min={1} max={180} required
                    value={timerSettings[key] || ''}
                    onChange={event => setTimerSettings({ ...timerSettings, [key]: Number(event.target.value) })} />
                </div>
              ))}
            </div>

            <TimerOptions value={timerSettings} onChange={patch => setTimerSettings(prev => ({ ...prev, ...patch }))} />

            <label className="row-between" style={{ cursor: 'pointer', padding: '4px 0' }}>
              <span style={{ fontSize: 13.5 }}>Completion chime sound</span>
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                style={{ width: 17, height: 17, accentColor: 'var(--accent)' }}
              />
            </label>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              Save Preferences
            </button>
          </form>

          <hr className="divider" />

          {/* PWA Install section */}
          <div className="stack-sm">
            <div className="row" style={{ gap: 7, fontSize: 13, fontWeight: 600 }}>
              <Smartphone size={15} />
              <span>Install as App (PWA)</span>
            </div>
            {canInstallPwa ? (
              <button type="button" className="btn btn-secondary" onClick={onInstallPwa}>
                <Download size={14} />
                <span>Install Meridian to Home Screen</span>
              </button>
            ) : (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--fg-muted)', lineHeight: 1.5 }}>
                On iPhone Safari tap <strong>Share → Add to Home Screen</strong>. On Android/Chrome or desktop, use the install icon in the address bar. Works fully offline.
              </p>
            )}
          </div>

          <hr className="divider" />

          {/* Zero-Infra Sync Code & JSON */}
          <div className="stack-sm">
            <div style={{ fontSize: 13, fontWeight: 600 }}>Move Data Between Devices</div>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--fg-muted)' }}>
              Zero servers needed: copy a compact Sync Code or export a JSON backup anytime.
            </p>
            <div className="grid-2" style={{ gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopySync}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Copied Code' : 'Copy Sync Code'}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  downloadFile(`meridian-backup-${toDateKey()}.json`, JSON.stringify(state, null, 2), 'application/json')
                }
              >
                <Download size={14} />
                <span>Export JSON</span>
              </button>
            </div>
            <div className="row" style={{ gap: 8, marginTop: 4 }}>
              <input
                className="input mono"
                style={{ fontSize: 12 }}
                placeholder="Paste MRD1: sync code to restore…"
                value={syncInput}
                onChange={(e) => setSyncInput(e.target.value)}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => replace('Restore Sync Code', () => parseSyncCode(syncInput))} disabled={!syncInput.trim()}>
                Restore
              </button>
            </div>
            {syncError && <div role="alert" style={{ overflowWrap: 'anywhere', fontSize: 12, color: 'var(--danger)' }}>{syncError}</div>}

            <button type="button" className="btn btn-ghost btn-sm" onClick={exportPrevious}>
              Export previous workspace
            </button>
            <div className="grid-3" style={{ gap: 8, marginTop: 8 }}>
              <label className="btn btn-ghost btn-sm" style={{ border: '1px solid var(--border)', cursor: 'pointer' }}>
                <Upload size={13} />
                <span>Import JSON</span>
                <input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handleImportJson} />
              </label>
              <button type="button" className="btn btn-ghost btn-sm" style={{ border: '1px solid var(--border)' }} onClick={() => replace('Load demo data', createSeedState)}>
                Load Demo
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => replace('Start blank and keep preferences', () => createBlankState(state.settings))}>
                Start Blank
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
