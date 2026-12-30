import React, { useState } from 'react';
import { Check, Flame, Plus, Trash2, X } from 'lucide-react';
import type { Habit } from '../types';
import { addDays, formatDayShort, formatShortDate, toDateKey } from '../lib/dates';
import { compute30DayRate, computeBestStreak, computeStreak } from '../lib/metrics';

interface HabitsViewProps {
  habits: Habit[];
  onToggleHabit: (id: string, dateKey: string) => void;
  onAddHabit: (data: { name: string; category: string; timeOfDay: string }) => void;
  onDeleteHabit: (id: string) => void;
}

export const HabitsView: React.FC<HabitsViewProps> = ({
  habits,
  onToggleHabit,
  onAddHabit,
  onDeleteHabit,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Health');
  const [timeOfDay, setTimeOfDay] = useState('Morning');

  const today = toDateKey();
  const days7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));

  const doneToday = habits.filter((h) => h.history[today]).length;
  const bestActive = habits.length ? Math.max(...habits.map(computeStreak)) : 0;
  const avg30 = habits.length
    ? Math.round(habits.reduce((a, h) => a + compute30DayRate(h), 0) / habits.length)
    : 0;

  const heatCells = Array.from({ length: 84 }, (_, i) => {
    const dk = addDays(today, i - 83);
    const done = habits.filter((h) => h.history[dk]).length;
    const ratio = habits.length ? done / habits.length : 0;
    return { dk, done, total: habits.length, ratio };
  });

  const heatColor = (ratio: number) => {
    if (ratio <= 0) return 'var(--surface-muted)';
    if (ratio < 0.35) return 'color-mix(in srgb, var(--success) 30%, var(--surface-muted))';
    if (ratio < 0.65) return 'color-mix(in srgb, var(--success) 56%, var(--surface-muted))';
    if (ratio < 0.99) return 'color-mix(in srgb, var(--success) 80%, var(--surface-muted))';
    return 'var(--success)';
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAddHabit({ name: name.trim(), category, timeOfDay });
    setName('');
    setModalOpen(false);
  };

  return (
    <div className="page-wrap stack-lg">
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Habits</h1>
          <p className="page-sub tabular">{doneToday} of {habits.length} done today · {avg30}% 30-day average</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
          <Plus size={15} /> New Habit
        </button>
      </div>

      <div className="grid-3">
        <div className="kpi-card">
          <div className="kpi-label">Today</div>
          <div className="kpi-value">{doneToday}<small>/{habits.length}</small></div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Longest Active Streak</div>
          <div className="kpi-value">{bestActive}<small> days</small></div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">30-Day Consistency</div>
          <div className="kpi-value">{avg30}%</div>
        </div>
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="habit-table">
            <thead>
              <tr>
                <th>Ritual</th>
                {days7.map((dk) => (
                  <th key={dk} style={{ color: dk === today ? 'var(--fg)' : undefined, fontWeight: dk === today ? 700 : 500 }}>
                    <div>{formatDayShort(dk)}</div>
                    <div className="tabular">{dk.slice(8)}</div>
                  </th>
                ))}
                <th style={{ textAlign: 'right' }}>Streak</th>
                <th style={{ textAlign: 'right' }}>Best</th>
                <th style={{ textAlign: 'right' }}>30d</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {habits.length === 0 ? (
                <tr>
                  <td colSpan={12} style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--fg-muted)' }}>
                    No habits yet. Add your first daily ritual to begin building streaks.
                  </td>
                </tr>
              ) : (
                habits.map((h) => {
                  const streak = computeStreak(h);
                  const best = computeBestStreak(h);
                  const rate = compute30DayRate(h);
                  return (
                    <tr key={h.id}>
                      <td>
                        <div style={{ fontWeight: 500, fontSize: 14 }}>{h.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{h.category} · {h.timeOfDay}</div>
                      </td>
                      {days7.map((dk) => {
                        const checked = !!h.history[dk];
                        return (
                          <td key={dk}>
                            <button
                              type="button"
                              className={`habit-day-btn ${checked ? 'checked' : ''}`}
                              onClick={() => onToggleHabit(h.id, dk)}
                              title={`${h.name} · ${formatShortDate(dk)}`}
                            >
                              <Check size={14} strokeWidth={3} />
                            </button>
                          </td>
                        );
                      })}
                      <td style={{ textAlign: 'right' }}>
                        <span
                          className="row tabular"
                          style={{
                            justifyContent: 'flex-end',
                            gap: 4,
                            fontWeight: 600,
                            fontSize: 13,
                            color: streak > 0 ? 'var(--warning)' : 'var(--fg-muted)',
                          }}
                        >
                          {streak > 0 && <Flame size={13} fill="currentColor" />}
                          {streak}d
                        </span>
                      </td>
                      <td className="tabular" style={{ textAlign: 'right', fontSize: 12.5, color: 'var(--fg-muted)' }}>{best}d</td>
                      <td className="tabular" style={{ textAlign: 'right', fontSize: 12.5, color: 'var(--fg-secondary)' }}>{rate}%</td>
                      <td style={{ textAlign: 'right', paddingRight: 14 }}>
                        <button type="button" className="btn-icon" onClick={() => onDeleteHabit(h.id)} title="Delete habit">
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 12-week Heatmap */}
      <section className="card card-pad">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
          <div>
            <h2 className="card-title">12-Week Consistency</h2>
            <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--fg-muted)' }}>Hover any square to inspect that day</p>
          </div>
          <div className="row" style={{ gap: 5, fontSize: 12, color: 'var(--fg-muted)' }}>
            <span>Less</span>
            {[0, 0.25, 0.5, 0.8, 1].map((r) => (
              <span key={r} style={{ width: 12, height: 12, borderRadius: 3, background: heatColor(r), display: 'inline-block' }} />
            ))}
            <span>More</span>
          </div>
        </div>
        <div style={{ overflowX: 'auto', paddingBottom: 4 }}>
          <div className="heatmap-grid">
            {heatCells.map((c) => (
              <div
                key={c.dk}
                className="heatmap-cell"
                style={{ background: heatColor(c.ratio) }}
                title={`${formatShortDate(c.dk)} (${c.dk}): ${c.done}/${c.total} habits`}
              />
            ))}
          </div>
        </div>
      </section>

      {modalOpen && (
        <div className="backdrop" onClick={(e) => e.target === e.currentTarget && setModalOpen(false)}>
          <div className="modal-panel" style={{ maxWidth: 420 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>New Habit</h3>
              <button type="button" className="btn-icon" onClick={() => setModalOpen(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <form className="modal-body stack-md" onSubmit={handleCreate}>
              <div>
                <label className="label">Habit name</label>
                <input autoFocus className="input" placeholder="e.g. Meditate 10 minutes" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="grid-2" style={{ gap: 10 }}>
                <div>
                  <label className="label">Category</label>
                  <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option>Health</option><option>Focus</option><option>Learning</option><option>Mind</option><option>Finance</option>
                  </select>
                </div>
                <div>
                  <label className="label">Time of day</label>
                  <select className="select" value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value)}>
                    <option>Morning</option><option>Afternoon</option><option>Evening</option><option>Anytime</option>
                  </select>
                </div>
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Create Habit</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
