import { createSeedState } from '../src/lib/seed';

export function legacyFixture() {
  const state = createSeedState();
  return {
    version: 1,
    settings: { ...state.settings, name: 'Ada 名 📝' },
    tasks: state.tasks, habits: state.habits, focusSessions: state.focusSessions,
    notes: state.notes, transactions: state.transactions, goals: state.goals,
    budgets: state.budgets, checkins: state.checkins,
  };
}

export function previousWorkspace(state = createSeedState()) {
  const { recurrenceSeries: _series, recurrenceExclusions: _skips, pendingBills: _bills, ...previous } = state;
  return { ...previous, version: 4 };
}

export const taskSource = {
  kind: 'task' as const, template: {
    title: 'Plan the day', notes: 'Review calendar', priority: 'high' as const, tag: 'Routine',
    starred: true, estimateMin: 10, subtasks: ['Check mail', 'Pick priorities'],
  },
};
export const billSource = {
  kind: 'expense' as const, template: { amount: 12.75, category: 'Utilities', description: 'Electricity' },
};
