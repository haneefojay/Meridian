import type { AppSettings, AppState, TimerPreferences } from '../types';
import { addDays, formatShortDate, shiftMonthKey, toDateKey, toMonthKey } from './dates';

export const DEFAULT_TIMER_PREFERENCES: TimerPreferences = {
  pomodoroEnabled: true,
  autoStartBreaks: true,
  autoStartFocus: false,
  keepScreenAwake: false,
  timerNotifications: false,
};

export const DEFAULT_SETTINGS: AppSettings = {
  ...DEFAULT_TIMER_PREFERENCES,
  name: 'Friend',
  currency: 'NGN',
  dailyFocusGoal: 120,
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  soundEnabled: true,
  theme: 'system',
};

export function createBlankState(settings = DEFAULT_SETTINGS): AppState {
  return {
    version: 5, initialized: true, settings: { ...settings },
    recurrenceSeries: [], recurrenceExclusions: [], pendingBills: [],
    tasks: [], archivedTasks: [], habits: [], focusSessions: [], notes: [],
    transactions: [], budgets: {}, goals: [], checkins: {},
  };
}

export function createSeedState(): AppState {
  const today = toDateKey();
  const thisMonth = toMonthKey();

  const buildHabitHistory = (rate: number, streakTail: number): Record<string, boolean> => {
    const hist: Record<string, boolean> = {};
    for (let i = 0; i < 84; i++) {
      const dk = addDays(today, -i);
      if (i < streakTail) hist[dk] = true;
      else if (i === streakTail) hist[dk] = false;
      else if (Math.abs(Math.sin((i + 13) * rate * 11.7)) < rate) hist[dk] = true;
    }
    return hist;
  };

  const habits = [
    { id: 'h1', name: 'Deep Work (60m)', category: 'Focus', timeOfDay: 'Morning', targetPerWeek: 6, history: buildHabitHistory(0.78, 6) },
    { id: 'h2', name: 'Move / Exercise', category: 'Health', timeOfDay: 'Morning', targetPerWeek: 5, history: buildHabitHistory(0.68, 4) },
    { id: 'h3', name: 'Read 25 pages', category: 'Learning', timeOfDay: 'Evening', targetPerWeek: 7, history: buildHabitHistory(0.82, 9) },
    { id: 'h4', name: 'Hydrate (2.5L)', category: 'Health', timeOfDay: 'Anytime', targetPerWeek: 7, history: buildHabitHistory(0.86, 11) },
    { id: 'h5', name: 'Evening Reflection', category: 'Mind', timeOfDay: 'Evening', targetPerWeek: 5, history: buildHabitHistory(0.6, 0) },
  ];
  habits[0].history[today] = true;
  habits[1].history[today] = true;
  habits[3].history[today] = true;
  habits[2].history[today] = false;
  habits[4].history[today] = false;

  const makeTx = (
    id: string,
    type: 'income' | 'expense',
    amount: number,
    category: string,
    description: string,
    daysAgo: number,
    monthOverride?: string
  ) => ({
    id,
    type,
    amount,
    category,
    description,
    date: monthOverride ? `${monthOverride}-15` : addDays(today, -daysAgo),
  });

  return {
    ...createBlankState(),
    tasks: [
      {
        id: 't1',
        title: 'Finalize quarterly roadmap & top 3 outcomes',
        notes: 'Prune low-leverage commitments and lock deep-work blocks on the calendar.',
        status: 'todo',
        priority: 'high',
        dueDate: today,
        tag: 'Strategy',
        estimateMin: 45,
        focusedMin: 25,
        starred: true,
        subtasks: [
          { id: 'st1', title: 'Audit active projects', done: true },
          { id: 'st2', title: 'Define 3 non-negotiable outcomes', done: true },
          { id: 'st3', title: 'Schedule morning deep-work slots', done: false },
        ],
        createdAt: Date.now() - 86400000 * 3,
      },
      {
        id: 't2',
        title: 'Polish landing page copy & mobile rhythm',
        notes: 'Tighten hero headline, remove filler, and double-check thumb navigation.',
        status: 'in_progress',
        priority: 'high',
        dueDate: today,
        tag: 'Work',
        estimateMin: 60,
        focusedMin: 25,
        starred: true,
        subtasks: [
          { id: 'st4', title: 'Draft 3 sharper headlines', done: true },
          { id: 'st5', title: 'Verify spacing on 390px viewport', done: false },
        ],
        createdAt: Date.now() - 86400000 * 2,
      },
      {
        id: 't3',
        title: 'Renew fiber internet & electricity bill',
        notes: 'Log receipts under Utilities after payment.',
        status: 'todo',
        priority: 'medium',
        dueDate: addDays(today, 1),
        tag: 'Life',
        estimateMin: 15,
        focusedMin: 0,
        starred: false,
        subtasks: [],
        createdAt: Date.now() - 86400000 * 2,
      },
      {
        id: 't4',
        title: 'Read one chapter & distill two takeaways',
        notes: 'Add mental models into Notes under Ideas.',
        status: 'todo',
        priority: 'low',
        dueDate: today,
        tag: 'Learning',
        estimateMin: 30,
        focusedMin: 0,
        starred: true,
        subtasks: [],
        createdAt: Date.now() - 86400000,
      },
      {
        id: 't5',
        title: 'Plan weekend dinner with close friends',
        notes: 'Check availability and pick a quiet spot.',
        status: 'todo',
        priority: 'medium',
        dueDate: addDays(today, 3),
        tag: 'Personal',
        estimateMin: 20,
        focusedMin: 0,
        starred: false,
        subtasks: [],
        createdAt: Date.now() - 86400000 * 4,
      },
      {
        id: 't6',
        title: 'Morning mobility & 5km easy run',
        notes: 'Steady cadence, relaxed shoulders.',
        status: 'done',
        priority: 'medium',
        dueDate: today,
        tag: 'Health',
        estimateMin: 40,
        focusedMin: 40,
        starred: false,
        subtasks: [],
        completedAt: Date.now() - 3600000 * 5,
        createdAt: Date.now() - 86400000,
      },
    ],
    habits,
    focusSessions: [
      { id: 'fs1', date: addDays(today, -6), minutes: 55, label: 'Deep reading', taskId: null },
      { id: 'fs2', date: addDays(today, -5), minutes: 80, label: 'Architecture planning', taskId: null },
      { id: 'fs3', date: addDays(today, -4), minutes: 45, label: 'Inbox & review', taskId: null },
      { id: 'fs4', date: addDays(today, -3), minutes: 110, label: 'Build prototype', taskId: null },
      { id: 'fs5', date: addDays(today, -2), minutes: 65, label: 'Writing & synthesis', taskId: null },
      { id: 'fs6', date: addDays(today, -1), minutes: 95, label: 'Sprint deliverables', taskId: null },
      { id: 'fs7', date: today, minutes: 25, label: 'Finalize quarterly roadmap & top 3 outcomes', taskId: 't1', completedAt: '09:30' },
      { id: 'fs8', date: today, minutes: 25, label: 'Polish landing page copy & mobile rhythm', taskId: 't2', completedAt: '11:10' },
    ],
    notes: [
      {
        id: 'n1',
        title: 'Welcome to Meridian',
        tag: 'Personal',
        pinned: true,
        content: `# A quieter way to run your day

Everything in **Meridian** is local-first, offline-ready, and designed to install cleanly on your phone or desktop home screen.

## Quick shortcuts
- Press \`⌘K\` (or \`Ctrl+K\`) to search or jump anywhere
- Press \`N\` to capture a task, note, or expense in a second
- On **Focus**, press \`Space\` to start or pause your timer

## This week's rhythm
- [x] Pick 3 starred priorities for today
- [ ] Run two uninterrupted deep-work blocks
- [ ] Capture one reflection before bed
- [ ] Check monthly category budgets

> Calm, repeatable systems quietly outperform bursts of intensity.`,
        createdAt: Date.now() - 86400000 * 4,
        updatedAt: Date.now() - 3600000 * 3,
      },
      {
        id: 'n2',
        title: 'Systems over Intensity',
        tag: 'Ideas',
        pinned: false,
        content: `## Notes from reading

Small daily rituals reduce activation energy. When the next step is obvious and the workspace feels calm, consistency follows naturally.

### Three evening prompts
1. What moved the needle most today?
2. What friction can I remove for tomorrow morning?
3. What am I grateful for right now?`,
        createdAt: Date.now() - 86400000 * 2,
        updatedAt: Date.now() - 86400000,
      },
      {
        id: 'n3',
        title: `Journal — ${formatShortDate(today)}`,
        tag: 'Journal',
        pinned: false,
        content: `### Gratitude
Clear morning headspace and getting outside early.

### Today's main win
Finishing the core roadmap before switching into reactive work.

### Evening reflection
- `,
        createdAt: Date.now() - 3600000 * 6,
        updatedAt: Date.now() - 3600000 * 2,
      },
    ],
    transactions: [
      makeTx('tx1', 'income', 850000, 'Salary', 'Monthly salary deposit', 12),
      makeTx('tx2', 'income', 220000, 'Freelance', 'Product design sprint', 4),
      makeTx('tx3', 'expense', 180000, 'Housing', 'Monthly rent & service charge', 11),
      makeTx('tx4', 'expense', 64500, 'Food', 'Groceries & meal prep', 8),
      makeTx('tx5', 'expense', 32000, 'Utilities', 'Fiber internet & power', 6),
      makeTx('tx6', 'expense', 28500, 'Transport', 'Fuel & ride shares', 5),
      makeTx('tx7', 'expense', 45000, 'Learning', 'Workshop & books', 3),
      makeTx('tx8', 'expense', 24000, 'Health', 'Gym membership', 2),
      makeTx('tx9', 'expense', 19500, 'Leisure', 'Dinner out', 1),
      makeTx('tx10', 'expense', 14200, 'Food', 'Coffee & lunch', 0),
      makeTx('tx11', 'income', 850000, 'Salary', 'Salary', 0, shiftMonthKey(thisMonth, -1)),
      makeTx('tx12', 'income', 140000, 'Freelance', 'Advisory session', 0, shiftMonthKey(thisMonth, -1)),
      makeTx('tx13', 'expense', 520000, 'Housing', 'Monthly total', 0, shiftMonthKey(thisMonth, -1)),
      makeTx('tx14', 'income', 850000, 'Salary', 'Salary', 0, shiftMonthKey(thisMonth, -2)),
      makeTx('tx15', 'expense', 490000, 'Food', 'Monthly total', 0, shiftMonthKey(thisMonth, -2)),
      makeTx('tx16', 'income', 790000, 'Salary', 'Salary', 0, shiftMonthKey(thisMonth, -3)),
      makeTx('tx17', 'income', 180000, 'Freelance', 'Landing page', 0, shiftMonthKey(thisMonth, -3)),
      makeTx('tx18', 'expense', 560000, 'Housing', 'Monthly total', 0, shiftMonthKey(thisMonth, -3)),
      makeTx('tx19', 'income', 790000, 'Salary', 'Salary', 0, shiftMonthKey(thisMonth, -4)),
      makeTx('tx20', 'expense', 445000, 'Food', 'Monthly total', 0, shiftMonthKey(thisMonth, -4)),
      makeTx('tx21', 'income', 760000, 'Salary', 'Salary', 0, shiftMonthKey(thisMonth, -5)),
      makeTx('tx22', 'expense', 480000, 'Utilities', 'Monthly total', 0, shiftMonthKey(thisMonth, -5)),
    ],
    budgets: {
      Food: 140000,
      Transport: 60000,
      Housing: 200000,
      Utilities: 50000,
      Health: 40000,
      Leisure: 55000,
      Learning: 60000,
      Other: 35000,
    },
    goals: [
      {
        id: 'g1',
        title: 'Build 6-month emergency reserve',
        area: 'Finance',
        targetDate: addDays(today, 180),
        current: 2450000,
        target: 3600000,
        unit: '₦',
        milestones: [
          { id: 'ms1', title: 'Hit first milestone', done: true },
          { id: 'ms2', title: 'Automate monthly transfer', done: true },
          { id: 'ms3', title: 'Reach 75% buffer', done: false },
        ],
      },
      {
        id: 'g2',
        title: 'Read 18 high-signal books',
        area: 'Learning',
        targetDate: addDays(today, 240),
        current: 11,
        target: 18,
        unit: 'books',
        milestones: [
          { id: 'ms4', title: 'Finish Q1 list', done: true },
          { id: 'ms5', title: 'Write synthesis notes', done: false },
        ],
      },
      {
        id: 'g3',
        title: 'Run a sub-25 minute 5K',
        area: 'Health',
        targetDate: addDays(today, 90),
        current: 28,
        target: 35,
        unit: 'sessions',
        milestones: [
          { id: 'ms6', title: '3 runs/week for 4 weeks', done: true },
          { id: 'ms7', title: 'Benchmark time trial', done: false },
        ],
      },
      {
        id: 'g4',
        title: 'Ship 2 independent side projects',
        area: 'Creativity',
        targetDate: addDays(today, 140),
        current: 1,
        target: 2,
        unit: 'launches',
        milestones: [
          { id: 'ms8', title: 'Launch first PWA', done: true },
          { id: 'ms9', title: 'Collect real feedback', done: false },
        ],
      },
    ],
    checkins: {
      [today]: { mood: 4, intention: 'Ship cleanly and protect two quiet deep-work blocks.' },
    },
  };
}
