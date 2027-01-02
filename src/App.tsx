import { useCallback, useEffect, useState } from 'react';
import type { AppSettings, AppState, RouteId, TaskStatus, ThemePref, ToastItem } from './types';
import { formatShortDate, toDateKey, uid } from './lib/dates';
import { TaskSeriesDialog } from './components/TaskSeriesDialog';
import { addPayment } from './lib/payments';
import { startTaskSeries } from './lib/taskRecurrence';
import { removeRecord, restoreRecord } from './lib/recurrenceActions';
import { applyTheme } from './lib/storage';
import type { WorkspaceStore } from './lib/workspaceStore';
import {
  adjustManualGoalProgress, archiveCompletedTasks, recordFocusSession,
  restoreTasks, setTaskStatus, toggleHabitDay, updateTask,
} from './lib/actions';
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
import { FocusView } from './views/FocusView';
import { OPEN_FOCUS } from './lib/notifications';
import { useFocusTimer } from './hooks/useFocusTimer';
import { makeSession } from './lib/timer';
import { NotesView } from './views/NotesView';
import { FinanceView } from './views/FinanceView';
import { GoalsView } from './views/GoalsView';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const VALID_ROUTES: RouteId[] = ['today', 'tasks', 'habits', 'focus', 'notes', 'finance', 'goals'];

export default function App({ state, store, saveStatus }: {
  state: AppState;
  store: WorkspaceStore;
  saveStatus: 'saved' | 'saving' | 'error';
}) {
  // Ignore callbacks queued by the pre-import workspace, including timer completions.
  const { generation, replacing } = store.read();
  const setState = useCallback((action: (current: AppState) => AppState) => {
    if (store.read().generation === generation) store.update(action);
  }, [generation, store]);
  useEffect(() => () => audioEngine.stop(), []);

  const [route, setRoute] = useState<RouteId>(() => {
    const param = new URLSearchParams(window.location.search).get('view') as RouteId | null;
    return param && VALID_ROUTES.includes(param) ? param : 'today';
  });
  // Overlays
  const [cmdOpen, setCmdOpen] = useState(false);
  const [qcState, setQcState] = useState<{ open: boolean; tab: 'task' | 'note' | 'expense'; status: TaskStatus; recurring?: boolean }>({
    open: false,
    tab: 'task',
    status: 'todo',
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [schedule, setSchedule] = useState<{ seriesId?: string } | null>(null);
  const [drawerTaskId, setDrawerTaskId] = useState<string | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(() => state.notes[0]?.id || null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // PWA install prompt
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const [ambient, setAmbient] = useState<AmbientMode>('off');
  const [volume, setVolume] = useState(0.32);

  const pushToast = useCallback((message: string, opts?: { tone?: ToastItem['tone']; onUndo?: () => void }) => {
    const id = uid('toast');
    setToasts((prev) => [...prev.slice(-3), { id, message, tone: opts?.tone, onUndo: opts?.onUndo }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, opts?.onUndo ? 4800 : 2600);
  }, []);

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

  const timer = useFocusTimer(store, pushToast);
  const { mode: timerMode, toggle: toggleTimer } = timer;

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (replacing || schedule || (e.target instanceof Element && e.target.closest('dialog[open]'))) return;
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
      } else if (e.key === ' ' && route === 'focus' && tag !== 'button' && !e.repeat &&
        !settingsOpen && !qcState.open && !cmdOpen && !drawerTaskId) {
        e.preventDefault();
        toggleTimer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [route, replacing, toggleTimer, settingsOpen, qcState.open, cmdOpen, drawerTaskId, schedule]);

  const navigate = (r: RouteId) => {
    setRoute(r);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  useEffect(() => {
    const openFocus = () => {
      setRoute('focus');
      window.scrollTo(0, 0);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin === location.origin && event.data?.type === OPEN_FOCUS) openFocus();
    };
    window.addEventListener(OPEN_FOCUS, openFocus);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener(OPEN_FOCUS, openFocus);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, []);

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

  const toggleTask = (id: string) => {
    setState(prev => {
      const task = prev.tasks.find(t => t.id === id);
      return task ? updateTask(prev, id, { status: task.status === 'done' ? 'todo' : 'done' }) : prev;
    });
  };

  const toggleHabit = (id: string, day: string) => setState(prev => toggleHabitDay(prev, id, day));

  const deleteTask = (id: string) => {
    const target = state.tasks.find((t) => t.id === id);
    if (!target) return;
    setDrawerTaskId(null);
    setState((prev) => removeRecord(prev, 'tasks', id));
    pushToast(target.occurrence && target.status !== 'done' ? 'Occurrence skipped' : 'Task deleted', {
      onUndo: () => setState((prev) => restoreRecord(prev, 'tasks', target)),
    });
  };

  const today = toDateKey();
  const openTasksCount = state.tasks.filter((t) => t.status !== 'done').length;
  const pendingHabitsCount = state.habits.filter((h) => !h.history[today]).length;
  const drawerTask = state.tasks.find((t) => t.id === drawerTaskId) || null;
  const selectedSeries = schedule?.seriesId && state.recurrenceSeries.find(s => s.id === schedule.seriesId);
  const scheduleTarget = selectedSeries && selectedSeries.kind === 'task'
    ? { series: selectedSeries, task: drawerTask ?? undefined }
    : schedule && drawerTask ? { task: drawerTask } : null;
  const timerModeLabel =
    timerMode === 'short' ? 'Short break' : timerMode === 'long' ? 'Long break' : timerMode === 'stopwatch' ? 'Flow' : 'Focus';

  return (
    <div className="app-shell" inert={replacing}>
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
        timerRunning={timer.running}
        timerSeconds={timerMode === 'stopwatch' ? timer.elapsedSec : timer.remainingSec}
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
              timer.link(id);
              navigate('focus');
            }}
            onToggleHabit={toggleHabit}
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
            state={state}
            onManage={seriesId => setSchedule({ seriesId })}
            onRestore={id => {
              setState(prev => restoreTasks(prev, new Set([id])));
              pushToast('Restored to completed tasks');
            }}
            onToggleTask={toggleTask}
            onStarTask={(id) =>
              setState((prev) => ({
                ...prev,
                tasks: prev.tasks.map((t) => (t.id === id ? { ...t, starred: !t.starred } : t)),
              }))
            }
            onOpenTask={(id) => setDrawerTaskId(id)}
            onFocusTask={(id) => {
              timer.link(id);
              navigate('focus');
            }}
            onMoveStatus={(id, status) => setState(prev => updateTask(prev, id, { status }))}
            onClearDone={() => {
              const ids = new Set(state.tasks.filter(t => t.status === 'done').map(t => t.id));
              setState(archiveCompletedTasks);
              pushToast(`Archived ${ids.size} completed`, {
                onUndo: () => setState(prev => restoreTasks(prev, ids)),
              });
            }}
            onOpenNewTask={(st = 'todo', recurring) => setQcState({ open: true, tab: 'task', status: st, recurring })}
          />
        )}

        {route === 'habits' && (
          <HabitsView
            habits={state.habits}
            onToggleHabit={toggleHabit}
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
            completedFocus={timer.completedFocus}
            wakeStatus={timer.wakeStatus}
            onPreferences={patch => setState(prev => ({ ...prev, settings: { ...prev.settings, ...patch } }))}
            running={timer.running}
            active={timer.active}
            interrupted={timer.interrupted}
            sessionLabel={timer.label}
            remainingSec={timer.remainingSec}
            totalSec={timer.totalSec}
            elapsedSec={timer.elapsedSec}
            linkedTaskId={timer.linkedTaskId}
            ambient={ambient}
            volume={volume}
            onChangeMode={timer.select}
            onPreset={minutes => timer.select('focus', minutes)}
            onToggleRun={toggleTimer}
            onReset={timer.reset}
            onComplete={timer.finish}
            onSelectTask={timer.link}
            onChangeAmbient={(m) => {
              setAmbient(m);
              audioEngine.setMode(m, volume);
            }}
            onChangeVolume={(v) => {
              setVolume(v);
              audioEngine.setVolume(v);
            }}
            onLogManual={(label, mins) => {
              const session = makeSession(uid('fs'), mins, label, null, Date.now());
              setState(prev => recordFocusSession(prev, session));
              pushToast(`Logged ${mins}m focus session`);
            }}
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
            onOpenNewTx={recurring => setQcState({ open: true, tab: 'expense', status: 'todo', recurring })}
            onUpdate={(action, message, undo) => {
              setState(action);
              pushToast(message, { onUndo: undo ? () => setState(undo) : undefined });
            }}
            onDeleteTx={(id) => {
              const target = state.transactions.find((t) => t.id === id);
              if (!target) return;
              setState((prev) => removeRecord(prev, 'transactions', id));
              pushToast('Transaction deleted', {
                onUndo: () => setState((prev) => restoreRecord(prev, 'transactions', target)),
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
            onStepGoal={(id, delta) => setState(prev => adjustManualGoalProgress(prev, id, delta))}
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
          currency={state.settings.currency}
          initialTab={qcState.tab}
          defaultStatus={qcState.status}
          recurring={qcState.recurring}
          onClose={() => setQcState((p) => ({ ...p, open: false }))}
          onAddTask={(d, rule) => {
            if (rule) {
              const id = uid('series');
              setState(prev => startTaskSeries(prev, id, rule, {
                title: d.title, priority: d.priority, tag: d.tag, notes: '', estimateMin: 30, starred: false, subtasks: [],
              }, Date.now()));
              pushToast('Recurring task scheduled');
              return;
            }
            setState((prev) => ({
              ...prev,
              tasks: [
                setTaskStatus({
                  id: uid('t'), ...d, status: 'todo', notes: '', estimateMin: 30,
                  focusedMin: 0, starred: false, subtasks: [], createdAt: Date.now(),
                }, d.status),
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
            pushToast('Note added');
          }}
          onAddTx={(entry, repeat) => {
            const id = uid(repeat ? 'series' : 'tx');
            setState(prev => addPayment(prev, id, entry, repeat, Date.now()));
            pushToast(repeat ? 'Schedule added to Finance' : entry.type === 'income' ? 'Income recorded' : 'Expense recorded');
          }}
        />
      )}

      {drawerTask && (
        <TaskDrawer
          key={drawerTask.id}
          task={drawerTask}
          onSchedule={() => setSchedule({ seriesId: drawerTask.occurrence?.seriesId })}
          onClose={() => setDrawerTaskId(null)}
          onUpdate={next => setState(prev => updateTask(prev, next.id, next))}
          onDelete={deleteTask}
          onFocus={(id) => {
            timer.link(id);
            setDrawerTaskId(null);
            navigate('focus');
          }}
        />
      )}

      {scheduleTarget && (
        <TaskSeriesDialog
          state={state}
          target={scheduleTarget}
          onClose={() => setSchedule(null)}
          onSave={(action, message) => {
            setState(action);
            setSchedule(null);
            pushToast(message);
          }}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          state={state}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={(nextSettings: AppSettings) => {
            setState((prev) => ({ ...prev, settings: nextSettings }));
            pushToast('Preferences updated');
          }}
          onReplaceState={store.replace}
          getPrevious={async () => (await store.db.get('workspace', 'previous'))?.state}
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
