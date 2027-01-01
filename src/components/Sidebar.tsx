import React, { useState } from 'react';
import {
  CheckSquare,
  Compass,
  Download,
  FileText,
  Flame,
  MoreHorizontal,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Target,
  Timer,
  Wallet,
  X,
} from 'lucide-react';
import type { RouteId, ThemePref } from '../types';
import { formatClock } from '../lib/dates';

interface SidebarProps {
  route: RouteId;
  onNavigate: (r: RouteId) => void;
  userName: string;
  openTasksCount: number;
  pendingHabitsCount: number;
  saveStatus: 'saved' | 'saving' | 'error';
  theme: ThemePref;
  onCycleTheme: () => void;
  onOpenCommand: () => void;
  onOpenQuickCapture: () => void;
  onOpenSettings: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  timerRunning: boolean;
  timerSeconds: number;
  timerModeLabel: string;
}

const DAILY_NAV: Array<{ id: RouteId; label: string; icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }> }> = [
  { id: 'today', label: 'Today', icon: Compass },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'habits', label: 'Habits', icon: Flame },
  { id: 'focus', label: 'Focus', icon: Timer },
];

const LIFE_NAV: Array<{ id: RouteId; label: string; icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }> }> = [
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'finance', label: 'Finance', icon: Wallet },
  { id: 'goals', label: 'Goals', icon: Target },
];

const ROUTE_TITLES: Record<RouteId, string> = {
  today: 'Today',
  tasks: 'Tasks',
  habits: 'Habits',
  focus: 'Focus',
  notes: 'Notes',
  finance: 'Finance',
  goals: 'Goals',
};

export const AppShellNav: React.FC<SidebarProps> = ({
  route,
  onNavigate,
  userName,
  openTasksCount,
  pendingHabitsCount,
  saveStatus,
  theme,
  onCycleTheme,
  onOpenCommand,
  onOpenQuickCapture,
  onOpenSettings,
  canInstallPwa,
  onInstallPwa,
  timerRunning,
  timerSeconds,
  timerModeLabel,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  const isDark =
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

  const getBadge = (id: RouteId) => {
    if (id === 'tasks' && openTasksCount > 0) return openTasksCount;
    if (id === 'habits' && pendingHabitsCount > 0) return pendingHabitsCount;
    return null;
  };

  const mobileMoreActive = route === 'notes' || route === 'finance' || route === 'goals';

  return (
    <>
      {/* Desktop Slim Sidebar */}
      <aside className="sidebar" aria-label="Primary sidebar">
        <div className="brand-row">
          <div className="brand-mark">
            <img src="/icons/icon-192.png" alt="Meridian" />
          </div>
          <div className="min-w-0">
            <div className="brand-name">Meridian</div>
            <div className="brand-sub truncate">{userName}&apos;s space</div>
          </div>
        </div>

        <button type="button" className="cmd-trigger" onClick={onOpenCommand}>
          <span className="cmd-trigger-left">
            <Search size={14} />
            <span>Search or jump…</span>
          </span>
          <span className="kbd">⌘K</span>
        </button>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <div>
            <div className="nav-group-label">Daily</div>
            <div className="stack-sm" style={{ gap: 2 }}>
              {DAILY_NAV.map((item) => {
                const Icon = item.icon;
                const badge = getBadge(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-btn ${route === item.id ? 'active' : ''}`}
                    onClick={() => onNavigate(item.id)}
                  >
                    <Icon size={16} strokeWidth={1.85} className="nav-icon" />
                    <span>{item.label}</span>
                    {badge !== null && <span className="nav-badge">{badge}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="nav-group-label">Library</div>
            <div className="stack-sm" style={{ gap: 2 }}>
              {LIFE_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-btn ${route === item.id ? 'active' : ''}`}
                    onClick={() => onNavigate(item.id)}
                  >
                    <Icon size={16} strokeWidth={1.85} className="nav-icon" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        {canInstallPwa && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: '100%', marginBottom: 8 }}
            onClick={onInstallPwa}
          >
            <Download size={14} />
            <span>Install App</span>
          </button>
        )}

        {timerRunning && route !== 'focus' && (
          <button
            type="button"
            className="sidebar-mini-timer"
            onClick={() => onNavigate('focus')}
          >
            <span className="row min-w-0" style={{ gap: 8 }}>
              <span className="pulse-dot" />
              <span className="truncate" style={{ fontSize: 12.5, fontWeight: 500 }}>
                {timerModeLabel}
              </span>
            </span>
            <span className="mono tabular" style={{ fontSize: 12.5, fontWeight: 600 }}>
              {formatClock(timerSeconds)}
            </span>
          </button>
        )}

        <div className="sidebar-footer">
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'space-between' }}
            onClick={onOpenQuickCapture}
          >
            <span className="row" style={{ gap: 7 }}>
              <Plus size={16} strokeWidth={2.2} />
              <span>Quick Capture</span>
            </span>
            <span className="mono" style={{ fontSize: 11.5, opacity: 0.78 }}>N</span>
          </button>

          <div className="sidebar-footer-row">
            <span className="save-status">
              <span className={`save-dot ${saveStatus === 'saving' ? 'saving' : ''}`} />
              <span>{saveStatus === 'saving' ? 'Saving…' : saveStatus === 'error' ? 'Not saved' : 'Saved locally'}</span>
            </span>
            <div className="row" style={{ gap: 2 }}>
              <button
                type="button"
                className="btn-icon"
                onClick={onCycleTheme}
                title={`Theme: ${theme}`}
                aria-label="Toggle theme"
              >
                {isDark ? <Sun size={15} /> : <Moon size={15} />}
              </button>
              <button
                type="button"
                className="btn-icon"
                onClick={onOpenSettings}
                title="Settings & Sync"
                aria-label="Settings and sync"
              >
                <Settings size={15} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="mobile-header">
        <div className="row min-w-0" style={{ gap: 10 }}>
          <div className="brand-mark" style={{ width: 28, height: 28, borderRadius: 8 }}>
            <img src="/icons/icon-192.png" alt="Meridian" />
          </div>
          <span style={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.02em' }}>
            {ROUTE_TITLES[route]}
          </span>
          {timerRunning && route !== 'focus' && (
            <button
              type="button"
              className="badge badge-accent mono tabular"
              onClick={() => onNavigate('focus')}
            >
              {formatClock(timerSeconds)}
            </button>
          )}
        </div>
        <div className="row" style={{ gap: 4 }}>
          <button type="button" className="btn-icon" onClick={onOpenCommand} aria-label="Search">
            <Search size={18} />
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ width: 34, height: 34, padding: 0, borderRadius: 10 }}
            onClick={onOpenQuickCapture}
            aria-label="Quick capture"
          >
            <Plus size={18} strokeWidth={2.2} />
          </button>
        </div>
      </header>

      {/* Native Frosted Bottom Tab Bar */}
      <nav className="mobile-tabbar" aria-label="Mobile navigation">
        {DAILY_NAV.map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-tab-btn ${active ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              <Icon size={20} strokeWidth={active ? 2.2 : 1.75} />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`mobile-tab-btn ${mobileMoreActive ? 'active' : ''}`}
          onClick={() => setMoreOpen(true)}
        >
          <MoreHorizontal size={20} strokeWidth={mobileMoreActive ? 2.2 : 1.75} />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Sheet */}
      {moreOpen && (
        <div
          className="backdrop backdrop-sheet"
          onClick={(e) => e.target === e.currentTarget && setMoreOpen(false)}
        >
          <div className="sheet-panel">
            <div className="sheet-handle" />
            <div className="row-between" style={{ marginBottom: 14, padding: '0 4px' }}>
              <span style={{ fontSize: 16, fontWeight: 600 }}>Library & Settings</span>
              <button type="button" className="btn-icon" onClick={() => setMoreOpen(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="stack-sm">
              {LIFE_NAV.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-btn ${active ? 'active' : ''}`}
                    style={{ padding: '12px 14px', fontSize: 15 }}
                    onClick={() => {
                      onNavigate(item.id);
                      setMoreOpen(false);
                    }}
                  >
                    <Icon size={18} className="nav-icon" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <hr className="divider" style={{ margin: '6px 0' }} />
              {canInstallPwa && (
                <button
                  type="button"
                  className="nav-btn"
                  style={{ padding: '12px 14px', fontSize: 15 }}
                  onClick={() => {
                    onInstallPwa();
                    setMoreOpen(false);
                  }}
                >
                  <Download size={18} />
                  <span>Install Meridian App</span>
                </button>
              )}
              <button
                type="button"
                className="nav-btn"
                style={{ padding: '12px 14px', fontSize: 15 }}
                onClick={onCycleTheme}
              >
                {isDark ? <Sun size={18} /> : <Moon size={18} />}
                <span>Appearance: {theme.charAt(0).toUpperCase() + theme.slice(1)}</span>
              </button>
              <button
                type="button"
                className="nav-btn"
                style={{ padding: '12px 14px', fontSize: 15 }}
                onClick={() => {
                  setMoreOpen(false);
                  onOpenSettings();
                }}
              >
                <Settings size={18} />
                <span>Settings, Backup & Sync</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
