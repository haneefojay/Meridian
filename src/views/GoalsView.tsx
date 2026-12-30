import React, { useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import type { CurrencyCode, Goal } from '../types';
import { LIFE_AREAS, addDays, formatMoney, formatShortDate, isCurrencyUnit, toDateKey } from '../lib/dates';

interface GoalsViewProps {
  goals: Goal[];
  currency: CurrencyCode;
  onAddGoal: (g: Omit<Goal, 'id'>) => void;
  onStepGoal: (id: string, delta: number) => void;
  onToggleMilestone: (goalId: string, milestoneId: string) => void;
  onDeleteGoal: (id: string) => void;
}

export const GoalsView: React.FC<GoalsViewProps> = ({
  goals,
  currency,
  onAddGoal,
  onStepGoal,
  onToggleMilestone,
  onDeleteGoal,
}) => {
  const [areaFilter, setAreaFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [area, setArea] = useState('Career');
  const [targetDate, setTargetDate] = useState(addDays(toDateKey(), 90));
  const [current, setCurrent] = useState(0);
  const [target, setTarget] = useState(10);
  const [unit, setUnit] = useState('steps');

  const filtered = areaFilter === 'All' ? goals : goals.filter((g) => g.area === areaFilter);

  const areaStats = LIFE_AREAS.map((a, idx) => {
    const list = goals.filter((g) => g.area === a);
    const avg = list.length
      ? Math.round(list.reduce((acc, g) => acc + Math.min(100, Math.round((g.current / Math.max(1, g.target)) * 100)), 0) / list.length)
      : 0;
    return { area: a, avg, colorVar: `--chart-${(idx % 6) + 1}` };
  });

  const overall = goals.length
    ? Math.round(goals.reduce((acc, g) => acc + Math.min(100, (g.current / Math.max(1, g.target)) * 100), 0) / goals.length)
    : 0;

  const fmtVal = (v: number, u: string) =>
    isCurrencyUnit(u) ? formatMoney(v, currency) : `${v} ${u}`;

  return (
    <div className="page-wrap stack-lg">
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Goals</h1>
          <p className="page-sub tabular">{goals.length} active goals · {overall}% average progress</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
          <Plus size={15} /> New Goal
        </button>
      </div>

      <section className="card card-pad">
        <h2 className="card-title" style={{ marginBottom: 14 }}>Life Area Balance</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
          {areaStats.map((s) => {
            const active = areaFilter === s.area;
            return (
              <button
                key={s.area}
                type="button"
                onClick={() => setAreaFilter(active ? 'All' : s.area)}
                style={{
                  textAlign: 'left',
                  padding: '12px 13px',
                  borderRadius: 12,
                  border: `1px solid ${active ? 'var(--accent)' : 'var(--border-subtle)'}`,
                  background: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  transition: 'all 140ms var(--ease)',
                }}
              >
                <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{s.area}</div>
                <div className="tabular" style={{ fontSize: 19, fontWeight: 600, marginTop: 2 }}>{s.avg}%</div>
                <div className="progress-track" style={{ marginTop: 8, height: 5 }}>
                  <div className="progress-fill" style={{ width: `${s.avg}%`, background: `var(${s.colorVar})` }} />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className="row no-scrollbar" style={{ gap: 6, overflowX: 'auto' }}>
        {['All', ...LIFE_AREAS].map((a) => (
          <button
            key={a}
            type="button"
            className={`badge ${areaFilter === a ? 'badge-accent' : 'badge-muted'}`}
            style={{ padding: '6px 12px', fontSize: 12.5 }}
            onClick={() => setAreaFilter(a)}
          >
            {a}
          </button>
        ))}
      </div>

      <div className="grid-2">
        {filtered.length === 0 ? (
          <div className="card card-pad" style={{ gridColumn: '1 / -1', textAlign: 'center', color: 'var(--fg-muted)' }}>
            No goals in this life area yet.
          </div>
        ) : (
          filtered.map((g) => {
            const pct = Math.min(100, Math.round((g.current / Math.max(1, g.target)) * 100));
            const done = pct >= 100;
            const step = g.target >= 10000 ? Math.round(g.target * 0.05) : 1;
            return (
              <article key={g.id} className="card card-pad card-interactive" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 18 }}>
                <div>
                  <div className="row-between" style={{ alignItems: 'flex-start' }}>
                    <div>
                      <span className={`badge ${done ? 'badge-success' : 'badge-muted'}`}>
                        {g.area}{done ? ' · Done' : ''}
                      </span>
                      <h3 style={{ margin: '10px 0 0', fontSize: 16.5, fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.3 }}>
                        {g.title}
                      </h3>
                    </div>
                    <button type="button" className="btn-icon" onClick={() => onDeleteGoal(g.id)} title="Delete goal">
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <div style={{ marginTop: 18 }}>
                    <div className="row-between tabular" style={{ fontSize: 12.5, marginBottom: 7 }}>
                      <span style={{ fontWeight: 500 }}>
                        {fmtVal(g.current, g.unit)}{' '}
                        <span style={{ color: 'var(--fg-muted)', fontWeight: 400 }}>/ {fmtVal(g.target, g.unit)}</span>
                      </span>
                      <span style={{ fontWeight: 600, color: done ? 'var(--success)' : 'var(--accent)' }}>{pct}%</span>
                    </div>
                    <div className="progress-track" style={{ height: 7 }}>
                      <div className="progress-fill" style={{ width: `${pct}%`, background: done ? 'var(--success)' : 'var(--accent)' }} />
                    </div>
                  </div>

                  {g.milestones.length > 0 && (
                    <div className="stack-sm" style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-subtle)', gap: 6 }}>
                      {g.milestones.map((ms) => (
                        <button
                          key={ms.id}
                          type="button"
                          className="row"
                          style={{ gap: 9, textAlign: 'left', fontSize: 13 }}
                          onClick={() => onToggleMilestone(g.id, ms.id)}
                        >
                          <span className={`check-circle sm ${ms.done ? 'checked' : ''}`}>
                            <Check size={10} strokeWidth={3} />
                          </span>
                          <span style={{ textDecoration: ms.done ? 'line-through' : 'none', color: ms.done ? 'var(--fg-muted)' : 'var(--fg-secondary)' }}>
                            {ms.title}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="row-between" style={{ paddingTop: 14, borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap', gap: 8 }}>
                  <span className="tabular" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                    {g.targetDate ? `Target ${formatShortDate(g.targetDate)}` : 'Open-ended'}
                  </span>
                  <div className="row" style={{ gap: 6 }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onStepGoal(g.id, -step)}>−</button>
                    <button type="button" className="btn btn-primary btn-sm tabular" onClick={() => onStepGoal(g.id, step)}>
                      +{isCurrencyUnit(g.unit) ? formatMoney(step, currency) : step}
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {modalOpen && (
        <div className="backdrop" onClick={(e) => e.target === e.currentTarget && setModalOpen(false)}>
          <div className="modal-panel" style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>New Goal</h3>
              <button type="button" className="btn-icon" onClick={() => setModalOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <form
              className="modal-body stack-md"
              onSubmit={(e) => {
                e.preventDefault();
                if (!title.trim()) return;
                onAddGoal({
                  title: title.trim(),
                  area,
                  targetDate,
                  current: Number(current) || 0,
                  target: Math.max(1, Number(target) || 1),
                  unit: unit.trim() || 'steps',
                  milestones: [],
                });
                setTitle('');
                setModalOpen(false);
              }}
            >
              <div>
                <label className="label">Goal title</label>
                <input autoFocus className="input" placeholder="e.g. Run 100km this quarter" value={title} onChange={(e) => setTitle(e.target.value)} required />
              </div>
              <div className="grid-2" style={{ gap: 10 }}>
                <div>
                  <label className="label">Life area</label>
                  <select className="select" value={area} onChange={(e) => setArea(e.target.value)}>
                    {LIFE_AREAS.map((a) => <option key={a}>{a}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Target date</label>
                  <input className="input" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
                </div>
              </div>
              <div className="grid-3" style={{ gap: 8 }}>
                <div>
                  <label className="label">Start</label>
                  <input className="input tabular" type="number" step="any" value={current} onChange={(e) => setCurrent(Number(e.target.value))} />
                </div>
                <div>
                  <label className="label">Target</label>
                  <input className="input tabular" type="number" step="any" min={1} value={target} onChange={(e) => setTarget(Number(e.target.value))} required />
                </div>
                <div>
                  <label className="label">Unit</label>
                  <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} />
                </div>
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Create Goal</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
