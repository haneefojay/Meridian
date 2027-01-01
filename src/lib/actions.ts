import type { AppState, Task, TaskStatus, Transaction, FocusSession } from '../types';

export function setTaskStatus(task: Task, status: TaskStatus, now = Date.now()): Task {
  if (status === task.status) return task;
  return { ...task, status, completedAt: status === 'done' ? now : null };
}

export function updateTask(state: AppState, id: string, patch: Partial<Task>): AppState {
  return {
    ...state,
    tasks: state.tasks.map(task => {
      if (task.id !== id) return task;
      const { status, completedAt } = setTaskStatus(task, patch.status ?? task.status);
      return { ...task, ...patch, id, status, completedAt, occurrence: task.occurrence };
    }),
  };
}

export function archiveCompletedTasks(state: AppState): AppState {
  return {
    ...state,
    tasks: state.tasks.filter(task => task.status !== 'done'),
    archivedTasks: [...state.archivedTasks, ...state.tasks.filter(task => task.status === 'done')],
  };
}

export function restoreTasks(state: AppState, ids: Set<string>): AppState {
  return {
    ...state,
    tasks: [...state.tasks, ...state.archivedTasks.filter(task => ids.has(task.id))],
    archivedTasks: state.archivedTasks.filter(task => !ids.has(task.id)),
  };
}

export function toggleHabitDay(state: AppState, id: string, day: string): AppState {
  return {
    ...state,
    habits: state.habits.map(h => h.id === id
      ? { ...h, history: { ...h.history, [day]: !h.history[day] } } : h),
  };
}

export function adjustManualGoalProgress(state: AppState, id: string, delta: number): AppState {
  return {
    ...state,
    goals: state.goals.map(g => g.id === id ? { ...g, current: Math.max(0, g.current + delta) } : g),
  };
}

export function addTransaction(state: AppState, tx: Transaction): AppState {
  if (state.transactions.some(t => t.id === tx.id)) return state;
  return { ...state, transactions: [tx, ...state.transactions] };
}

export function recordFocusSession(state: AppState, session: FocusSession): AppState {
  if (state.focusSessions.some(s => s.id === session.id)) return state;
  const credit = (t: Task) => t.id === session.taskId ? { ...t, focusedMin: t.focusedMin + session.minutes } : t;
  return {
    ...state,
    focusSessions: [...state.focusSessions, session],
    tasks: state.tasks.map(credit),
    archivedTasks: state.archivedTasks.map(credit),
  };
}
