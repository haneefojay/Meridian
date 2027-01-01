import React, { useState } from 'react';
import { Maximize2, Minimize2, Pause, Play, Plus, RotateCcw, Volume2, X } from 'lucide-react';
import type { AppState, TimerPreferences } from '../types';
import type { WakeStatus } from '../hooks/useWakeLock';
import { TimerOptions } from '../components/TimerOptions';
import type { AmbientMode } from '../lib/audio';
import { formatClock, toDateKey } from '../lib/dates';
import { getFocusMinutes } from '../lib/metrics';
import type { TimerMode } from '../lib/timer';

interface FocusViewProps {
  state: AppState;
  mode: TimerMode;
  completedFocus: number;
  wakeStatus: WakeStatus;
  onPreferences: (patch: Partial<TimerPreferences>) => void;
  running: boolean;
  active: boolean;
  interrupted: boolean;
  sessionLabel: string;
  remainingSec: number;
  totalSec: number;
  elapsedSec: number;
  linkedTaskId: string | null;
  ambient: AmbientMode;
  volume: number;
  onChangeMode: (m: TimerMode) => void;
  onPreset: (minutes: number) => void;
  onToggleRun: () => void;
  onReset: () => void;
  onComplete: () => void;
  onSelectTask: (id: string | null) => void;
  onChangeAmbient: (m: AmbientMode) => void;
  onChangeVolume: (v: number) => void;
  onLogManual: (label: string, minutes: number) => void;
  onTestChime: () => void;
}

export const FocusView: React.FC<FocusViewProps> = ({
  state,
  mode,
  completedFocus,
  wakeStatus,
  onPreferences,
  running,
  active,
  interrupted,
  sessionLabel,
  remainingSec,
  totalSec,
  elapsedSec,
  linkedTaskId,
  ambient,
  volume,
  onChangeMode,
  onPreset,
  onToggleRun,
  onReset,
  onComplete,
  onSelectTask,
  onChangeAmbient,
  onChangeVolume,
  onLogManual,
  onTestChime,
}) => {
  const [zen, setZen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [mLabel, setMLabel] = useState('Deep work session');
  const [mMins, setMMins] = useState(30);

  const today = toDateKey();
  const todayMinutes = getFocusMinutes(state, today);
  const goal = state.settings.dailyFocusGoal || 120;
  const goalPct = Math.min(100, Math.round((todayMinutes / goal) * 100));
  const todaySessions = state.focusSessions.filter((s) => s.date === today).slice().reverse();
  const openTasks = state.tasks.filter((t) => t.status !== 'done' || (active && t.id === linkedTaskId));
  const activeTask = openTasks.find(t => t.id === linkedTaskId);
  const workingLabel = active ? sessionLabel : activeTask?.title;

  const cycling = state.settings.pomodoroEnabled && mode !== 'stopwatch';
  const canSkip = cycling && (mode === 'short' || mode === 'long');
  const phase = mode === 'focus' ? `Focus ${completedFocus + 1} of 4`
    : `${mode === 'long' ? 'Long' : 'Short'} break · ${completedFocus} of 4 complete`;
  const wakeLabel = {
    active: 'Keeping screen awake', unavailable: 'Screen lock unavailable',
    requesting: 'Requesting screen lock…', released: 'Screen lock released', off: '',
  }[wakeStatus];

  const r = 114;
  const c = 2 * Math.PI * r;
  const progress =
    mode === 'stopwatch'
      ? (elapsedSec % 3600) / 3600
      : totalSec > 0
      ? (totalSec - remainingSec) / totalSec
      : 0;
  const clock = mode === 'stopwatch' ? formatClock(elapsedSec) : formatClock(remainingSec);

  const renderTimerCore = (isZen = false) => (
    <div className="focus-stage" style={isZen ? { gap: 18 } : undefined}>
      <div className="segmented" style={{ marginBottom: isZen ? 12 : 24 }}>
        {([['focus', 'Focus'], ['short', 'Short Break'], ['long', 'Long Break'], ['stopwatch', 'Flow']] as const).map(([id, label]) => (
          <button key={id} type="button" className={`seg-btn ${mode === id ? 'active' : ''}`} aria-pressed={mode === id} onClick={() => onChangeMode(id)}>
            {label}
          </button>
        ))}
      </div>

      {cycling && <div className="cycle-status" role="status">
        <span aria-hidden="true" className="cycle-dots">
          {[1, 2, 3, 4].map(n => <i key={n} className={n <= completedFocus ? 'filled' : ''} />)}
        </span>
        {phase}
      </div>}
      <div className="focus-ring-wrap">
        <div className={`focus-aura ${running ? 'active' : ''}`} />
        <svg viewBox="0 0 268 268" style={{ transform: 'rotate(-90deg)', position: 'relative' }}>
          <circle cx="134" cy="134" r={r} fill="none" stroke="var(--surface-muted)" strokeWidth="9" />
          <circle
            cx="134"
            cy="134"
            r={r}
            fill="none"
            stroke={mode === 'short' || mode === 'long' ? 'var(--info)' : 'var(--accent)'}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - Math.max(0, Math.min(1, progress)))}
            style={{ transition: 'stroke-dashoffset 500ms linear' }}
          />
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 14%',
            textAlign: 'center',
          }}
        >
          <div role="timer" aria-label={mode === 'stopwatch' ? 'Elapsed time' : 'Time remaining'}
            className={`focus-clock${clock.length > 5 ? ' focus-clock-long' : ''}`}>{clock}</div>
          <div
            className="truncate"
            style={{ marginTop: 10, fontSize: 12.5, color: 'var(--fg-muted)', maxWidth: '100%' }}
          >
            {mode === 'short' ? 'Step back & stretch' : mode === 'long' ? 'Full recharge'
              : workingLabel || 'One thing at a time'}
          </div>
        </div>
      </div>

      {wakeLabel && <div className="wake-status" role="status">{wakeLabel}</div>}
      {interrupted && <p role="alert">Clock changed. Resume from the last known time or reset.</p>}
      <div className="focus-controls">
        <button type="button" className="btn btn-secondary focus-side-btn" onClick={onReset} aria-label="Reset">
          <RotateCcw size={17} />
        </button>
        <button
          type="button"
          className="btn btn-primary focus-main-btn"
          onClick={onToggleRun}
        >
          {running ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          <span>{running ? 'Pause' : active ? 'Resume' : 'Start'}</span>
        </button>
        <button type="button" className="btn btn-secondary focus-done-btn" onClick={onComplete} disabled={!active && !canSkip}>
          {canSkip ? 'Skip' : 'Done'}
        </button>
      </div>

      {mode === 'focus' && !running && (
        <div className="row-wrap" style={{ gap: 6, marginTop: 18, justifyContent: 'center' }}>
          {[15, 25, 45, 60].map((m) => (
            <button
              key={m}
              type="button"
              className={`badge tabular ${totalSec === m * 60 ? 'badge-accent' : 'badge-muted'}`}
              style={{ padding: '5px 11px', fontSize: 12.5 }}
              onClick={() => onPreset(m)}
            >
              {m}m
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (zen) {
    return (
      <div className="focus-zen">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ position: 'fixed', top: 24, right: 24 }}
          onClick={() => setZen(false)}
        >
          <Minimize2 size={14} /> Exit Zen
        </button>
        {renderTimerCore(true)}
      </div>
    );
  }

  return (
    <div className="page-wrap stack-lg">
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Focus Studio</h1>
          <p className="page-sub tabular">{todayMinutes}m of {goal}m daily goal ({goalPct}%)</p>
        </div>
        <div className="row-wrap" style={{ gap: 8 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setZen(true)}>
            <Maximize2 size={14} /> Zen Mode
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setManualOpen(true)}>
            <Plus size={14} /> Log Session
          </button>
        </div>
      </div>

      <div className="focus-grid">
        <section className="card focus-card">
          {renderTimerCore(false)}
          <div className="focus-task-wrap">
            <label className="label" htmlFor="focus-task">Working on</label>
            <select id="focus-task" className="select" disabled={active} value={activeTask?.id || ''} onChange={(e) => onSelectTask(e.target.value || null)}>
              <option value="">No linked task</option>
              {openTasks.map((t) => (
                <option key={t.id} value={t.id}>{t.title}</option>
              ))}
            </select>
            <TimerOptions value={state.settings} onChange={onPreferences} />
          </div>
        </section>

        <div className="stack-md">
          <section className="card card-pad stack-md">
            <div className="row-between">
              <h2 className="card-title">Ambient Soundscape</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onTestChime}>Test chime</button>
            </div>
            <div className="grid-2" style={{ gap: 8 }}>
              {([['off', 'Silence'], ['rain', 'Soft Rain'], ['brown', 'Brown Noise'], ['warm', 'Warm Hum']] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`btn btn-sm ${ambient === id ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => onChangeAmbient(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="row" style={{ gap: 10 }}>
              <Volume2 size={16} style={{ color: 'var(--fg-muted)', flexShrink: 0 }} />
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={volume}
                onChange={(e) => onChangeVolume(Number(e.target.value))}
                className="range-input"
              />
              <span className="tabular" style={{ fontSize: 12, color: 'var(--fg-muted)', width: 34, textAlign: 'right' }}>
                {Math.round(volume * 100)}%
              </span>
            </div>
          </section>

          <section className="card card-pad">
            <div className="card-title-row">
              <h2 className="card-title">Today&apos;s Log</h2>
              <span className="tabular" style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--accent)' }}>
                {todayMinutes} / {goal}m
              </span>
            </div>
            <div className="progress-track" style={{ marginBottom: 16 }}>
              <div className="progress-fill" style={{ width: `${goalPct}%`, background: 'var(--accent)' }} />
            </div>
            {todaySessions.length === 0 ? (
              <div style={{ padding: '20px 0', textAlign: 'center', fontSize: 13, color: 'var(--fg-muted)' }}>
                No sessions completed today yet.
              </div>
            ) : (
              <div className="stack-sm">
                {todaySessions.map((s) => (
                  <div
                    key={s.id}
                    className="row-between"
                    style={{ padding: '9px 0', borderBottom: '1px solid var(--border-subtle)' }}
                  >
                    <div className="min-w-0">
                      <div className="truncate" style={{ fontSize: 13.5, fontWeight: 500 }}>{s.label}</div>
                      {s.completedAt && <div className="tabular" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{s.completedAt}</div>}
                    </div>
                    <span className="badge badge-accent tabular">{s.minutes}m</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {manualOpen && (
        <div className="backdrop" onClick={(e) => e.target === e.currentTarget && setManualOpen(false)}>
          <div className="modal-panel" style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Log Focus Session</h3>
              <button type="button" className="btn-icon" onClick={() => setManualOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <form
              className="modal-body stack-md"
              onSubmit={(e) => {
                e.preventDefault();
                onLogManual(mLabel.trim() || 'Focus session', Math.max(1, Number(mMins) || 25));
                setManualOpen(false);
              }}
            >
              <div>
                <label className="label">Session description</label>
                <input className="input" value={mLabel} onChange={(e) => setMLabel(e.target.value)} />
              </div>
              <div>
                <label className="label">Minutes</label>
                <input className="input tabular" type="number" min={1} max={480} value={mMins} onChange={(e) => setMMins(Number(e.target.value))} required />
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Save Session</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
