import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppSettings, AppState, RouteId, TaskStatus, ThemePref, ToastItem } from './types';
import { formatShortDate, toDateKey, uid } from './lib/dates';
import { loadAppState, saveAppState, applyTheme } from './lib/storage';
import { createSeedState } from './lib/seed';
import { audioEngine, type AmbientMode } from './lib/audio';
import { AppShellNav } from './components/Sidebar';
import { CommandPalette } from './components/CommandPalette';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { TaskDrawer } from './components/TaskDrawer';
import { SettingsModal } from './components/SettingsModal';
import { ToastStack } from './components/ToastStack';
import { TodayView } from './views/TodayView';
import { TasksView } from './views/TasksView';
import { HabitsView } from './views/HabitsView';
import { FocusView, type TimerMode } from './views/FocusView';
import { NotesView } from './views/NotesView';
import { FinanceView } from './views/FinanceView';
import { GoalsView } from './views/GoalsView';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const VALID_ROUTES: RouteId[] = ['today', 'tasks', 'habits', 'focus', 'notes', 'finance', 'goals'];

export default function App() {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [route, setRoute] = useState<RouteId>(() => {
    const param = new URLSearchParams(window.location.search).get('view') as RouteId | null;
    return param && VALID_ROUTES.includes(param) ? param : 'today';
  });
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');

  // Overlays
  const [cmdOpen, setCmdOpen] = useState(false);
  const [qcState, setQcState] = useState<{ open: boolean; tab: 'task' | 'note' | 'expense'; status: TaskStatus }>({
    open: false,
    tab: 'task',
    status: 'todo',
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawerTaskId, setDrawerTaskId] = useState<string | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(() => state.notes[0]?.id || null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // PWA install prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Focus Timer State
  const [timerMode, setTimerMode] = useState<TimerMode>('focus');
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerTotal, setTimerTotal] = useState(() => state.settings.focusMinutes * 60);
  const [timerRemaining, setTimerRemaining] = useState(() => state.settings.focusMinutes * 60);
  const [timerElapsed, setTimerElapsed] = useState(0);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(() => state.tasks.find((t) => t.status !== 'done')?.id || null);
  const [ambient, setAmbient] = useState<AmbientMode>('off');
  const [volume, setVolume] = useState(0.32);

  const saveTimeoutRef = useRef<number | null>(null);

  const pushToast = useCallback((message: string, opts?: { tone?: ToastItem['tone']; onUndo?: () => void }) => {
    const id = uid('toast');
    setToasts((prev) => [...prev.slice(-3), { id, message, tone: opts?.tone, onUndo: opts?.onUndo }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, opts?.onUndo ? 4800 : 2600);
  }, []);

  // Persist state on change
  const isFirstRenderRef = useRef(true);
  useEffect(() => {
    saveAppState(state);
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    if (saveTimeoutRef.current) window.clearTimeout(saveTimeoutRef.current);
    const startId = window.setTimeout(() => setSaveStatus('saving'), 0);
    saveTimeoutRef.current = window.setTimeout(() => setSaveStatus('saved'), 380);
    return () => window.clearTimeout(startId);
  }, [state]);

  // Apply theme & listen to system scheme
  useEffect(() => {
    applyTheme(state.settings.theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => {
      if (state.settings.theme === 'system') applyTheme('system');
    };
    mq.addEventListener('change', onScheme);
    return () => mq.removeEventListener('change', onScheme);
  }, [state.settings.theme]);

  // Listen for PWA install prompt
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') {
      pushToast('Meridian installed');
    }
    setInstallPrompt(null);
  };

  // Timer tick
  const completeFocus = useCallback(
    (manualMins?: number, manualLabel?: string) => {
      setTimerRunning(false);
      const mins =
        manualMins ??
        (timerMode === 'stopwatch'
          ? Math.max(1, Math.round(timerElapsed / 60))
          : Math.max(1, Math.round((timerTotal - timerRemaining) / 60) || Math.round(timerTotal / 60)));

      if (timerMode === 'focus' || timerMode === 'stopwatch' || manualMins !== undefined) {
        const linked = state.tasks.find((t) => t.id === linkedTaskId);
        const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setState((prev) => ({
          ...prev,
          focusSessions: [
            ...prev.focusSessions,
            {
              id: uid('fs'),
              date: toDateKey(),
              minutes: mins,
              label: manualLabel || linked?.title || 'Focus session',
              taskId: manualMins === undefined ? linked?.id || null : null,
              completedAt: nowStr,
            },
          ],
          tasks:
            manualMins === undefined && linked
              ? prev.tasks.map((t) => (t.id === linked.id ? { ...t, focusedMin: (t.focusedMin || 0) + mins } : t))
              : prev.tasks,
        }));
        pushToast(`Logged ${mins}m focus session`);
      } else {
        pushToast('Break complete — ready when you are');
      }

      if (state.settings.soundEnabled) audioEngine.chime();
      setTimerElapsed(0);
      const base =
        timerMode === 'short'
          ? state.settings.shortBreakMinutes
          : timerMode === 'long'
          ? state.settings.longBreakMinutes
          : state.settings.focusMinutes;
      setTimerTotal(base * 60);
      setTimerRemaining(base * 60);
    },
    [linkedTaskId, pushToast, state.settings.focusMinutes, state.settings.longBreakMinutes, state.settings.shortBreakMinutes, state.settings.soundEnabled, state.tasks, timerElapsed, timerMode, timerRemaining, timerTotal]
  );

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      if (timerMode === 'stopwatch') {
        setTimerElapsed((s) => s + 1);
      } else {
        setTimerRemaining((s) => {
          if (s <= 1) {
            window.setTimeout(() => completeFocus(), 0);
            return 0;
          }
          return s - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerMode, completeFocus]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || (document.activeElement as HTMLElement | null)?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        setCmdOpen(false);
        setQcState((p) => ({ ...p, open: false }));
        setSettingsOpen(false);
        setDrawerTaskId(null);
        return;
      }
      if (typing) return;
      if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setQcState({ open: true, tab: 'task', status: 'todo' });
      } else if (e.key === ' ' && route === 'focus') {
        e.preventDefault();
        setTimerRunning((r) => !r);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [route]);

  const navigate = (r: RouteId) => {
    setRoute(r);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const openJournal = () => {
    const today = toDateKey();
    const title = `Journal — ${formatShortDate(today)}`;
    const existing = state.notes.find((n) => n.tag === 'Journal' && n.title === title);
    if (existing) {
      setActiveNoteId(existing.id);
    } else {
      const id = uid('n');
      setState((prev) => ({
        ...prev,
        notes: [
          {
            id,
            title,
            tag: 'Journal',
            pinned: false,
            content: `### Gratitude\n- \n\n### One win for today\n- \n\n### Evening reflection\n- `,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          },
          ...prev.notes,
        ],
      }));
      setActiveNoteId(id);
    }
    navigate('notes');
  };

  const cycleTheme = () => {
    const order: ThemePref[] = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(state.settings.theme) + 1) % order.length];
    setState((prev) => ({ ...prev, settings: { ...prev.settings, theme: next } }));
    pushToast(`Theme: ${next.charAt(0).toUpperCase() + next.slice(1)}`);
  };

  const changeTimerMode = (m: TimerMode) => {
    setTimerRunning(false);
    setTimerMode(m);
    if (m === 'stopwatch') {
      setTimerElapsed(0);
    } else {
      const mins =
        m === 'short'
          ? state.settings.shortBreakMinutes
          : m === 'long'
          ? state.settings.longBreakMinutes
          : state.settings.focusMinutes;
      setTimerTotal(mins * 60);
      setTimerRemaining(mins * 60);
    }
  };

  const resetTimer = () => {
    setTimerRunning(false);
    if (timerMode === 'stopwatch') setTimerElapsed(0);
    else setTimerRemaining(timerTotal);
  };

  const toggleTask = (id: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === id
          ? {
              ...t,
              status: t.status === 'done' ? 'todo' : 'done',
              completedAt: t.status === 'done' ? null : Date.now(),
            }
          : t
      ),
    }));
  };

  const deleteTask = (id: string) => {
    const target = state.tasks.find((t) => t.id === id);
    if (!target) return;
    setDrawerTaskId(null);
    setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
    pushToast('Task deleted', {
      onUndo: () => setState((prev) => ({ ...prev, tasks: [target, ...prev.tasks] })),
    });
  };

  const today = toDateKey();
  const openTasksCount = state.tasks.filter((t) => t.status !== 'done').length;
  const pendingHabitsCount = state.habits.filter((h) => !h.history[today]).length;
  const drawerTask = state.tasks.find((t) => t.id === drawerTaskId) || null;
  const timerModeLabel =
    timerMode === 'short' ? 'Short break' : timerMode === 'long' ? 'Long break' : timerMode === 'stopwatch' ? 'Flow' : 'Focus';

  return (
    <div className="app-shell">
      <AppShellNav
        route={route}
        onNavigate={navigate}
        userName={state.settings.name}
        openTasksCount={openTasksCount}
        pendingHabitsCount={pendingHabitsCount}
        saveStatus={saveStatus}
        theme={state.settings.theme}
        onCycleTheme={cycleTheme}
        onOpenCommand={() => setCmdOpen(true)}
        onOpenQuickCapture={() => setQcState({ open: true, tab: 'task', status: 'todo' })}
        onOpenSettings={() => setSettingsOpen(true)}
        canInstallPwa={!!installPrompt}
        onInstallPwa={handleInstallPwa}
        timerRunning={timerRunning}
        timerSeconds={timerMode === 'stopwatch' ? timerElapsed : timerRemaining}
        timerModeLabel={timerModeLabel}
      />

      <main className="main-content">
        {route === 'today' && (
          <TodayView
            state={state}
            onNavigate={navigate}
            onQuickAddTask={(parsed) => {
              setState((prev) => ({
                ...prev,
                tasks: [
                  {
                    id: uid('t'),
                    title: parsed.title,
                    notes: '',
                    status: 'todo',
                    priority: parsed.priority,
                    dueDate: parsed.dueDate,
                    tag: parsed.tag,
                    estimateMin: 30,
                    focusedMin: 0,
                    starred: false,
                    subtasks: [],
                    createdAt: Date.now(),
                  },
                  ...prev.tasks,
                ],
              }));
              pushToast('Task added');
            }}
            onToggleTask={toggleTask}
            onOpenTask={(id) => setDrawerTaskId(id)}
            onFocusTask={(id) => {
              setLinkedTaskId(id);
              navigate('focus');
            }}
            onToggleHabit={(hid, dk) =>
              setState((prev) => ({
                ...prev,
                habits: prev.habits.map((h) =>
                  h.id === hid ? { ...h, history: { ...h.history, [dk]: !h.history[dk] } } : h
                ),
              }))
            }
            onUpdateCheckin={(patch) =>
              setState((prev) => ({
                ...prev,
                checkins: {
                  ...prev.checkins,
                  [today]: {
                    mood: patch.mood ?? prev.checkins[today]?.mood ?? 0,
                    intention: patch.intention ?? prev.checkins[today]?.intention ?? '',
                  },
                },
              }))
            }
            onOpenJournal={openJournal}
          />
        )}

        {route === 'tasks' && (
          <TasksView
            tasks={state.tasks}
            onToggleTask={toggleTask}
            onStarTask={(id) =>
              setState((prev) => ({
                ...prev,
                tasks: prev.tasks.map((t) => (t.id === id ? { ...t, starred: !t.starred } : t)),
              }))
            }
            onOpenTask={(id) => setDrawerTaskId(id)}
            onFocusTask={(id) => {
              setLinkedTaskId(id);
              navigate('focus');
            }}
            onMoveStatus={(id, status) =>
              setState((prev) => ({
                ...prev,
                tasks: prev.tasks.map((t) => (t.id === id ? { ...t, status } : t)),
              }))
            }
            onClearDone={() => {
              const removed = state.tasks.filter((t) => t.status === 'done');
              setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.status !== 'done') }));
              pushToast(`Cleared ${removed.length} completed`, {
                onUndo: () => setState((prev) => ({ ...prev, tasks: [...prev.tasks, ...removed] })),
              });
            }}
            onOpenNewTask={(st = 'todo') => setQcState({ open: true, tab: 'task', status: st })}
          />
        )}

        {route === 'habits' && (
          <HabitsView
            habits={state.habits}
            onToggleHabit={(hid, dk) =>
              setState((prev) => ({
                ...prev,
                habits: prev.habits.map((h) =>
                  h.id === hid ? { ...h, history: { ...h.history, [dk]: !h.history[dk] } } : h
                ),
              }))
            }
            onAddHabit={(d) => {
              setState((prev) => ({
                ...prev,
                habits: [...prev.habits, { id: uid('h'), name: d.name, category: d.category, timeOfDay: d.timeOfDay, targetPerWeek: 7, history: {} }],
              }));
              pushToast('Habit added');
            }}
            onDeleteHabit={(id) => {
              const target = state.habits.find((h) => h.id === id);
              if (!target) return;
              setState((prev) => ({ ...prev, habits: prev.habits.filter((h) => h.id !== id) }));
              pushToast('Habit removed', {
                onUndo: () => setState((prev) => ({ ...prev, habits: [...prev.habits, target] })),
              });
            }}
          />
        )}

        {route === 'focus' && (
          <FocusView
            state={state}
            mode={timerMode}
            running={timerRunning}
            remainingSec={timerRemaining}
            totalSec={timerTotal}
            elapsedSec={timerElapsed}
            linkedTaskId={linkedTaskId}
            ambient={ambient}
            volume={volume}
            onChangeMode={changeTimerMode}
            onPreset={(mins) => {
              setTimerTotal(mins * 60);
              setTimerRemaining(mins * 60);
            }}
            onToggleRun={() => setTimerRunning((r) => !r)}
            onReset={resetTimer}
            onComplete={() => completeFocus()}
            onSelectTask={setLinkedTaskId}
            onChangeAmbient={(m) => {
              setAmbient(m);
              audioEngine.setMode(m, volume);
            }}
            onChangeVolume={(v) => {
              setVolume(v);
              audioEngine.setVolume(v);
            }}
            onLogManual={(label, mins) => completeFocus(mins, label)}
            onTestChime={() => audioEngine.chime()}
          />
        )}

        {route === 'notes' && (
          <NotesView
            notes={state.notes}
            activeNoteId={activeNoteId}
            onSelectNote={setActiveNoteId}
            onCreateNote={() => {
              const id = uid('n');
              setState((prev) => ({
                ...prev,
                notes: [
                  { id, title: 'Untitled note', tag: 'Personal', pinned: false, content: '', createdAt: Date.now(), updatedAt: Date.now() },
                  ...prev.notes,
                ],
              }));
              setActiveNoteId(id);
            }}
            onOpenJournal={openJournal}
            onUpdateNote={(id, patch) =>
              setState((prev) => ({
                ...prev,
                notes: prev.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
              }))
            }
            onDeleteNote={(id) => {
              const target = state.notes.find((n) => n.id === id);
              if (!target) return;
              setState((prev) => {
                const rest = prev.notes.filter((n) => n.id !== id);
                if (activeNoteId === id) setActiveNoteId(rest[0]?.id || null);
                return { ...prev, notes: rest };
              });
              pushToast('Note deleted', {
                onUndo: () => {
                  setState((prev) => ({ ...prev, notes: [target, ...prev.notes] }));
                  setActiveNoteId(target.id);
                },
              });
            }}
          />
        )}

        {route === 'finance' && (
          <FinanceView
            state={state}
            onOpenNewTx={() => setQcState({ open: true, tab: 'expense', status: 'todo' })}
            onDeleteTx={(id) => {
              const target = state.transactions.find((t) => t.id === id);
              if (!target) return;
              setState((prev) => ({ ...prev, transactions: prev.transactions.filter((t) => t.id !== id) }));
              pushToast('Transaction deleted', {
                onUndo: () => setState((prev) => ({ ...prev, transactions: [target, ...prev.transactions] })),
              });
            }}
            onUpdateBudget={(cat, limit) => {
              setState((prev) => ({ ...prev, budgets: { ...prev.budgets, [cat]: limit } }));
              pushToast(`${cat} budget updated`);
            }}
          />
        )}

        {route === 'goals' && (
          <GoalsView
            goals={state.goals}
            currency={state.settings.currency}
            onAddGoal={(g) => {
              setState((prev) => ({ ...prev, goals: [{ ...g, id: uid('g') }, ...prev.goals] }));
              pushToast('Goal created');
            }}
            onStepGoal={(id, delta) =>
              setState((prev) => ({
                ...prev,
                goals: prev.goals.map((g) => (g.id === id ? { ...g, current: Math.max(0, g.current + delta) } : g)),
              }))
            }
            onToggleMilestone={(gid, mid) =>
              setState((prev) => ({
                ...prev,
                goals: prev.goals.map((g) =>
                  g.id === gid
                    ? { ...g, milestones: g.milestones.map((m) => (m.id === mid ? { ...m, done: !m.done } : m)) }
                    : g
                ),
              }))
            }
            onDeleteGoal={(id) => {
              const target = state.goals.find((g) => g.id === id);
              if (!target) return;
              setState((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== id) }));
              pushToast('Goal deleted', {
                onUndo: () => setState((prev) => ({ ...prev, goals: [target, ...prev.goals] })),
              });
            }}
          />
        )}
      </main>

      {cmdOpen && (
        <CommandPalette
          state={state}
          onClose={() => setCmdOpen(false)}
          onNavigate={navigate}
          onOpenQuickCapture={(tab = 'task') => setQcState({ open: true, tab, status: 'todo' })}
          onOpenJournal={openJournal}
          onOpenTask={(id) => {
            navigate('tasks');
            setDrawerTaskId(id);
          }}
          onOpenNote={(id) => {
            setActiveNoteId(id);
            navigate('notes');
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {qcState.open && (
        <QuickCaptureModal
          initialTab={qcState.tab}
          defaultStatus={qcState.status}
          onClose={() => setQcState((p) => ({ ...p, open: false }))}
          onAddTask={(d) => {
            setState((prev) => ({
              ...prev,
              tasks: [
                { id: uid('t'), ...d, notes: '', estimateMin: 30, focusedMin: 0, starred: false, subtasks: [], createdAt: Date.now() },
                ...prev.tasks,
              ],
            }));
            pushToast('Task added');
          }}
          onAddNote={(d) => {
            const id = uid('n');
            setState((prev) => ({
              ...prev,
              notes: [{ id, ...d, pinned: false, createdAt: Date.now(), updatedAt: Date.now() }, ...prev.notes],
            }));
            setActiveNoteId(id);
            pushToast('Note saved');
          }}
          onAddTx={(d) => {
            setState((prev) => ({
              ...prev,
              transactions: [{ id: uid('tx'), ...d }, ...prev.transactions],
            }));
            pushToast(d.type === 'income' ? 'Income recorded' : 'Expense recorded');
          }}
        />
      )}

      {drawerTask && (
        <TaskDrawer
          task={drawerTask}
          onClose={() => setDrawerTaskId(null)}
          onUpdate={(next) =>
            setState((prev) => ({ ...prev, tasks: prev.tasks.map((t) => (t.id === next.id ? next : t)) }))
          }
          onDelete={deleteTask}
          onFocus={(id) => {
            setLinkedTaskId(id);
            setDrawerTaskId(null);
            navigate('focus');
          }}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          state={state}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={(nextSettings: AppSettings) => {
            setState((prev) => ({ ...prev, settings: nextSettings }));
            if (!timerRunning && timerMode === 'focus') {
              setTimerTotal(nextSettings.focusMinutes * 60);
              setTimerRemaining(nextSettings.focusMinutes * 60);
            }
            pushToast('Preferences saved');
          }}
          onReplaceState={(next, msg) => {
            setState(next);
            setActiveNoteId(next.notes[0]?.id || null);
            pushToast(msg);
          }}
          onResetDemo={() => {
            const seed = createSeedState();
            setState(seed);
            setActiveNoteId(seed.notes[0]?.id || null);
            pushToast('Demo workspace restored');
          }}
          onClearBlank={() => {
            setState((prev) => ({
              ...prev,
              tasks: [],
              habits: [],
              focusSessions: [],
              notes: [],
              transactions: [],
              goals: [],
              checkins: {},
            }));
            setActiveNoteId(null);
            pushToast('Cleared to blank workspace');
          }}
          canInstallPwa={!!installPrompt}
          onInstallPwa={handleInstallPwa}
        />
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
