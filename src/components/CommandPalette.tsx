import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckSquare,
  Compass,
  FileText,
  Flame,
  Plus,
  Search,
  Settings,
  Target,
  Timer,
  Wallet,
} from 'lucide-react';
import type { AppState, RouteId } from '../types';

interface CommandPaletteProps {
  state: AppState;
  onClose: () => void;
  onNavigate: (r: RouteId) => void;
  onOpenQuickCapture: (tab?: 'task' | 'note' | 'expense') => void;
  onOpenJournal: () => void;
  onOpenTask: (taskId: string) => void;
  onOpenNote: (noteId: string) => void;
  onOpenSettings: () => void;
}

interface CmdItem {
  id: string;
  label: string;
  group: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  state,
  onClose,
  onNavigate,
  onOpenQuickCapture,
  onOpenJournal,
  onOpenTask,
  onOpenNote,
  onOpenSettings,
}) => {
  const [query, setQuery] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const allItems = useMemo<CmdItem[]>(() => {
    return [
      { id: 'act-task', label: 'New Task', group: 'Quick Actions', icon: <Plus size={15} />, run: () => onOpenQuickCapture('task') },
      { id: 'act-note', label: 'New Note', group: 'Quick Actions', icon: <FileText size={15} />, run: () => onOpenQuickCapture('note') },
      { id: 'act-tx', label: 'Record Expense or Income', group: 'Quick Actions', icon: <Wallet size={15} />, run: () => onOpenQuickCapture('expense') },
      { id: 'act-journal', label: 'Open Today’s Journal', group: 'Quick Actions', icon: <FileText size={15} />, run: onOpenJournal },
      { id: 'act-settings', label: 'Settings, Theme & Sync Code', group: 'Quick Actions', icon: <Settings size={15} />, run: onOpenSettings },
      { id: 'nav-today', label: 'Go to Today', group: 'Navigate', icon: <Compass size={15} />, run: () => onNavigate('today') },
      { id: 'nav-tasks', label: 'Go to Tasks', group: 'Navigate', icon: <CheckSquare size={15} />, run: () => onNavigate('tasks') },
      { id: 'nav-habits', label: 'Go to Habits', group: 'Navigate', icon: <Flame size={15} />, run: () => onNavigate('habits') },
      { id: 'nav-focus', label: 'Go to Focus Studio', group: 'Navigate', icon: <Timer size={15} />, run: () => onNavigate('focus') },
      { id: 'nav-notes', label: 'Go to Notes', group: 'Navigate', icon: <FileText size={15} />, run: () => onNavigate('notes') },
      { id: 'nav-finance', label: 'Go to Finance', group: 'Navigate', icon: <Wallet size={15} />, run: () => onNavigate('finance') },
      { id: 'nav-goals', label: 'Go to Goals', group: 'Navigate', icon: <Target size={15} />, run: () => onNavigate('goals') },
      ...state.tasks.slice(0, 12).map((t) => ({
        id: `task-${t.id}`,
        label: t.title,
        group: `Task · ${t.tag}`,
        icon: <CheckSquare size={14} />,
        run: () => onOpenTask(t.id),
      })),
      ...state.notes.slice(0, 10).map((n) => ({
        id: `note-${n.id}`,
        label: n.title || 'Untitled note',
        group: `Note · ${n.tag}`,
        icon: <FileText size={14} />,
        run: () => onOpenNote(n.id),
      })),
    ];
  }, [state.tasks, state.notes, onNavigate, onOpenJournal, onOpenNote, onOpenQuickCapture, onOpenSettings, onOpenTask]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 12);
    return allItems
      .filter((it) => it.label.toLowerCase().includes(q) || it.group.toLowerCase().includes(q))
      .slice(0, 12);
  }, [allItems, query]);

  const safeIdx = idx < filtered.length ? idx : 0;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIdx((i) => (i + 1) % Math.max(1, filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIdx((i) => (i - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length));
    } else if (e.key === 'Enter' && filtered[safeIdx]) {
      e.preventDefault();
      const target = filtered[safeIdx];
      onClose();
      target.run();
    }
  };

  return (
    <div className="backdrop backdrop-top" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cmd-panel" role="dialog" aria-modal="true" aria-label="Command palette">
        <div
          className="row"
          style={{ padding: '14px 16px', borderBottom: '1px solid var(--border-subtle)', gap: 10 }}
        >
          <Search size={17} style={{ color: 'var(--fg-muted)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIdx(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search tasks, notes, or jump anywhere…"
            style={{
              flex: 1,
              border: 0,
              outline: 'none',
              background: 'transparent',
              fontSize: 15,
            }}
          />
          <span className="kbd">ESC</span>
        </div>

        <div style={{ maxHeight: 360, overflowY: 'auto', padding: 8 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--fg-muted)', fontSize: 13.5 }}>
              No matches found.
            </div>
          ) : (
            filtered.map((item, i) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setIdx(i)}
                onClick={() => {
                  onClose();
                  item.run();
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: i === safeIdx ? 'var(--accent-soft)' : 'transparent',
                  color: i === safeIdx ? 'var(--fg)' : 'var(--fg-secondary)',
                  textAlign: 'left',
                  fontSize: 13.5,
                  transition: 'background-color 100ms ease',
                }}
              >
                <span className="row min-w-0" style={{ gap: 10 }}>
                  <span style={{ color: i === safeIdx ? 'var(--accent)' : 'var(--fg-muted)', display: 'flex' }}>
                    {item.icon}
                  </span>
                  <span className="truncate" style={{ fontWeight: i === safeIdx ? 500 : 400 }}>
                    {item.label}
                  </span>
                </span>
                <span className="row" style={{ gap: 6, flexShrink: 0, fontSize: 12, color: 'var(--fg-muted)' }}>
                  <span>{item.group}</span>
                  {i === safeIdx && <ArrowRight size={13} />}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
