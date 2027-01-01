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
