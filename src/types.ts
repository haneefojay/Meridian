export type RouteId = 'today' | 'tasks' | 'habits' | 'focus' | 'notes' | 'finance' | 'goals';
export type ThemePref = 'system' | 'light' | 'dark';
export type CurrencyCode = 'NGN' | 'USD' | 'EUR' | 'GBP' | 'GHS' | 'KES' | 'INR';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'high' | 'medium' | 'low';

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  tag: string;
  estimateMin: number;
  focusedMin: number;
  starred: boolean;
  subtasks: Subtask[];
  createdAt: number;
  completedAt?: number | null;
}

export interface Habit {
  id: string;
  name: string;
  category: string;
  timeOfDay: string;
  targetPerWeek: number;
  history: Record<string, boolean>;
}

export interface FocusSession {
  id: string;
  date: string;
  minutes: number;
  label: string;
  taskId: string | null;
  completedAt?: string;
  completedAtMs?: number;
}

export interface Note {
  id: string;
  title: string;
  tag: string;
  pinned: boolean;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface Transaction {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  category: string;
  description: string;
  date: string;
}

export interface Milestone {
  id: string;
  title: string;
  done: boolean;
}

export interface Goal {
  id: string;
  title: string;
  area: string;
  targetDate: string;
  current: number;
  target: number;
  unit: string;
  milestones: Milestone[];
}

export interface DailyCheckin {
  mood: number;
  intention: string;
}

export interface TimerPreferences {
  pomodoroEnabled: boolean;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  keepScreenAwake: boolean;
  timerNotifications: boolean;
}

export interface AppSettings extends TimerPreferences {
  name: string;
  currency: CurrencyCode;
  dailyFocusGoal: number;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  soundEnabled: boolean;
  theme: ThemePref;
}

export interface AppState {
  version: 4;
  initialized: true;
  archivedTasks: Task[];
  settings: AppSettings;
  tasks: Task[];
  habits: Habit[];
  focusSessions: FocusSession[];
  notes: Note[];
  transactions: Transaction[];
  budgets: Record<string, number>;
  goals: Goal[];
  checkins: Record<string, DailyCheckin>;
}

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'success' | 'warning' | 'danger';
  onUndo?: () => void;
}
