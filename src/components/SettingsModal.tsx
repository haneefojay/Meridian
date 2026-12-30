import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, Upload, X } from 'lucide-react';
import type { AppSettings, AppState, CurrencyCode, ThemePref } from '../types';
import { CURRENCIES, downloadFile, toDateKey } from '../lib/dates';
import { createSyncCode, parseSyncCode } from '../lib/storage';

interface SettingsModalProps {
  state: AppState;
  onClose: () => void;
  onUpdateSettings: (next: AppSettings) => void;
  onReplaceState: (next: AppState, toastMsg: string) => void;
  onResetDemo: () => void;
  onClearBlank: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  state,
  onClose,
  onUpdateSettings,
  onReplaceState,
  onResetDemo,
  onClearBlank,
  canInstallPwa,
  onInstallPwa,
}) => {
  const [name, setName] = useState(state.settings.name);
  const [currency, setCurrency] = useState<CurrencyCode>(state.settings.currency);
  const [theme, setTheme] = useState<ThemePref>(state.settings.theme);
  const [dailyFocusGoal, setDailyFocusGoal] = useState(state.settings.dailyFocusGoal);
  const [focusMinutes, setFocusMinutes] = useState(state.settings.focusMinutes);
  const [soundEnabled, setSoundEnabled] = useState(state.settings.soundEnabled);
  const [copied, setCopied] = useState(false);
  const [syncInput, setSyncInput] = useState('');
  const [syncError, setSyncError] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      ...state.settings,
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

  const handleApplySync = () => {
    setSyncError('');
    try {
      const next = parseSyncCode(syncInput);
      onReplaceState(next, 'Synced data restored');
      setSyncInput('');
      onClose();
    } catch {
      setSyncError('Invalid sync code. Check that you copied the full MRD1: string.');
    }
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppState;
        if (!parsed || !Array.isArray(parsed.tasks)) throw new Error('Invalid');
        onReplaceState(parsed, 'Backup imported');
        onClose();
      } catch {
        setSyncError('Could not read that JSON backup file.');
      }
    };
    reader.readAsText(file);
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
                <label className="label">Currency</label>
                <select className="select" value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
                  {Object.entries(CURRENCIES).map(([code, cfg]) => (
                    <option key={code} value={code}>{cfg.label}</option>
                  ))}
                </select>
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
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleApplySync} disabled={!syncInput.trim()}>
                Restore
              </button>
            </div>
            {syncError && <div style={{ fontSize: 12, color: 'var(--danger)' }}>{syncError}</div>}

            <div className="grid-3" style={{ gap: 8, marginTop: 8 }}>
              <label className="btn btn-ghost btn-sm" style={{ border: '1px solid var(--border)', cursor: 'pointer' }}>
                <Upload size={13} />
                <span>Import JSON</span>
                <input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handleImportJson} />
              </label>
              <button type="button" className="btn btn-ghost btn-sm" style={{ border: '1px solid var(--border)' }} onClick={() => { onResetDemo(); onClose(); }}>
                Load Demo
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => { onClearBlank(); onClose(); }}>
                Start Blank
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
