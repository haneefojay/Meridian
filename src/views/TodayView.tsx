import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Flame, Play, Plus, Repeat2, Star } from 'lucide-react';
import type { AppState, RouteId, Task } from '../types';
import { MOOD_LEVELS, addDays, formatDayShort, formatMoney, formatShortDate, timeGreeting, toDateKey, toMonthKey } from '../lib/dates';
import { computeStreak, getFocusMinutes, getMonthFinance, parseQuickTaskInput } from '../lib/metrics';

interface TodayViewProps {
  state: AppState;
  onNavigate: (r: RouteId) => void;
  onQuickAddTask: (parsed: ReturnType<typeof parseQuickTaskInput>) => void;
  onToggleTask: (id: string) => void;
  onOpenTask: (id: string) => void;
  onFocusTask: (id: string) => void;
  onToggleHabit: (habitId: string, dateKey: string) => void;
  onUpdateCheckin: (patch: { mood?: number; intention?: string }) => void;
  onOpenJournal: () => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  state,
  onNavigate,
  onQuickAddTask,
  onToggleTask,
  onOpenTask,
  onFocusTask,
  onToggleHabit,
  onUpdateCheckin,
  onOpenJournal,
}) => {
  const [quickInput, setQuickInput] = useState('');
  const [taskFilter, setTaskFilter] = useState<'all' | 'today' | 'high'>('all');

  const today = toDateKey();
  const dateLabel = useMemo(() => {
    const [y, m, d] = today.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }, [today]);
  const dueToday = state.tasks.filter((t) => t.dueDate === today);
  const dueDone = dueToday.filter((t) => t.status === 'done').length;
  const habitsDone = state.habits.filter((h) => h.history[today]).length;
  const focusToday = getFocusMinutes(state, today);
  const focusGoal = state.settings.dailyFocusGoal || 120;
  const fin = getMonthFinance(state, toMonthKey());
  const checkin = state.checkins[today] || { mood: 0, intention: '' };

  // Combined daily rhythm score ring
  const tRatio = dueToday.length ? dueDone / dueToday.length : 1;
  const hRatio = state.habits.length ? habitsDone / state.habits.length : 1;
  const fRatio = Math.min(1, focusToday / focusGoal);
  const dayScore = Math.round(((tRatio + hRatio + fRatio) / 3) * 100);
  const ringR = 23;
  const ringC = 2 * Math.PI * ringR;

  const liveParsed = useMemo(() => (quickInput.trim() ? parseQuickTaskInput(quickInput) : null), [quickInput]);

  const priorities = state.tasks.filter((t) => t.starred).slice(0, 3);

  const openList = useMemo(() => {
    const pWeight: Record<string, number> = { high: 0, medium: 1, low: 2 };
    let list: Task[] = state.tasks.filter((t) => t.status !== 'done');
    if (taskFilter === 'today') list = list.filter((t) => t.dueDate === today);
    if (taskFilter === 'high') list = list.filter((t) => t.priority === 'high');
    return list.sort((a, b) => (pWeight[a.priority] ?? 1) - (pWeight[b.priority] ?? 1));
  }, [state.tasks, taskFilter, today]);

  const weekBars = useMemo(() => {
    const arr = [];
    for (let i = 6; i >= 0; i--) {
      const dk = addDays(today, -i);
      arr.push({ dk, day: formatDayShort(dk), minutes: getFocusMinutes(state, dk), isToday: dk === today });
    }
    return arr;
  }, [state, today]);
  const maxWeek = Math.max(focusGoal, ...weekBars.map((b) => b.minutes), 30);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim()) return;
    onQuickAddTask(parseQuickTaskInput(quickInput));
    setQuickInput('');
  };

  return (
    <div className="page-wrap stack-lg">
      {/* Editorial Hero */}
      <div className="today-hero">
        <div>
          <div className="hero-kicker">{dateLabel}</div>
          <h1 className="hero-greeting">
            {timeGreeting()}, {state.settings.name}.
          </h1>
          <div className="hero-meta tabular">
            {dueDone}/{dueToday.length} due tasks done · {habitsDone}/{state.habits.length} habits · {focusToday}m focused
          </div>
        </div>

        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="hero-ring-card" title="Combined daily momentum">
            <svg width="56" height="56" viewBox="0 0 56 56" style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}>
              <circle cx="28" cy="28" r={ringR} fill="none" stroke="var(--surface-muted)" strokeWidth="5" />
              <circle
                cx="28"
                cy="28"
                r={ringR}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringC * (1 - dayScore / 100)}
                style={{ transition: 'stroke-dashoffset 450ms var(--ease)' }}
              />
            </svg>
            <div>
              <div className="tabular" style={{ fontSize: 19, fontWeight: 600, lineHeight: 1.1 }}>{dayScore}%</div>
              <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>Daily rhythm</div>
            </div>
          </div>

          <button type="button" className="btn btn-secondary hide-mobile" onClick={onOpenJournal}>
            Journal
          </button>
          <button type="button" className="btn btn-primary hide-mobile" onClick={() => onNavigate('focus')}>
            <Play size={14} fill="currentColor" />
            <span>Focus</span>
          </button>
        </div>
      </div>

      {/* NLP Quick Capture Bar */}
      <form className="quick-capture-bar" onSubmit={handleSubmit}>
        <div className="quick-capture-row">
          <Plus size={18} style={{ color: 'var(--fg-muted)', flexShrink: 0 }} />
          <input
            className="quick-capture-input"
            placeholder="Add a task… (#tag !high)"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm" style={{ borderRadius: 10, padding: '8px 14px' }}>
            Add
          </button>
        </div>
        {liveParsed && (liveParsed.hasCustomTag || liveParsed.hasCustomPriority || liveParsed.hasCustomDue) && (
          <div className="row-wrap" style={{ paddingLeft: 28 }}>
            {liveParsed.hasCustomTag && <span className="badge badge-accent">#{liveParsed.tag}</span>}
            {liveParsed.hasCustomPriority && (
              <span className={`badge ${liveParsed.priority === 'high' ? 'badge-danger' : 'badge-warning'}`}>
                {liveParsed.priority} priority
              </span>
            )}
            {liveParsed.hasCustomDue && <span className="badge badge-muted">{formatShortDate(liveParsed.dueDate)}</span>}
          </div>
        )}
      </form>

      {/* KPI Momentum Row */}
      <div className="grid-kpi">
        <button type="button" className="kpi-card" onClick={() => onNavigate('tasks')}>
          <div className="kpi-label">Tasks Due Today</div>
          <div className="kpi-value">
            {dueDone}<small>/{dueToday.length}</small>
          </div>
          <div className="kpi-foot progress-track">
            <div
              className="progress-fill"
              style={{
                width: `${dueToday.length ? Math.round((dueDone / dueToday.length) * 100) : 100}%`,
                background: 'var(--chart-1)',
              }}
            />
          </div>
        </button>

        <button type="button" className="kpi-card" onClick={() => onNavigate('habits')}>
          <div className="kpi-label">Habits Today</div>
          <div className="kpi-value">
            {habitsDone}<small>/{state.habits.length}</small>
          </div>
          <div className="kpi-foot progress-track">
            <div
              className="progress-fill"
              style={{
                width: `${state.habits.length ? Math.round((habitsDone / state.habits.length) * 100) : 100}%`,
                background: 'var(--success)',
              }}
            />
          </div>
        </button>

        <button type="button" className="kpi-card" onClick={() => onNavigate('focus')}>
          <div className="kpi-label">Deep Focus</div>
          <div className="kpi-value">
            {focusToday}m<small> / {focusGoal}m</small>
          </div>
          <div className="kpi-foot progress-track">
            <div className="progress-fill" style={{ width: `${Math.round(fRatio * 100)}%`, background: 'var(--info)' }} />
          </div>
        </button>

        <button type="button" className="kpi-card" onClick={() => onNavigate('finance')}>
          <div className="kpi-label">Monthly Net</div>
          <div className="kpi-value truncate" style={{ fontSize: 22 }}>
            {formatMoney(fin.net, state.settings.currency)}
          </div>
          <div
            className="kpi-foot tabular"
            style={{ fontSize: 12, color: fin.savingsRate >= 20 ? 'var(--success)' : 'var(--fg-muted)' }}
          >
            {fin.savingsRate}% savings rate
          </div>
        </button>
      </div>

      {/* Main Split */}
      <div className="grid-today-main">
        {/* Left Column */}
        <div className="stack-md">
          {/* Intention & Top 3 */}
          <section className="card card-pad">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <h2 className="card-title">Today&apos;s Intention</h2>
              <div className="row-wrap" style={{ gap: 4 }}>
                {MOOD_LEVELS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => onUpdateCheckin({ mood: m.value })}
                    className={`badge ${checkin.mood === m.value ? 'badge-accent' : 'badge-muted'}`}
                    style={{ border: 'none', padding: '4px 9px' }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <input
              className="input"
              style={{ background: 'var(--bg-elevated)' }}
              placeholder="What single outcome makes today a win?"
              value={checkin.intention}
              onChange={(e) => onUpdateCheckin({ intention: e.target.value })}
            />

            {priorities.length > 0 && (
              <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--fg-muted)', marginBottom: 8 }}>
                  Top Priorities
                </div>
                <div className="stack-sm" style={{ gap: 4 }}>
                  {priorities.map((t) => (
                    <div key={t.id} className="row" style={{ padding: '7px 8px', borderRadius: 10, gap: 11 }}>
                      <button
                        type="button"
                        className={`check-circle round ${t.status === 'done' ? 'checked' : ''}`}
                        onClick={() => onToggleTask(t.id)}
                        aria-label="Toggle task"
                      >
                        <Check size={12} strokeWidth={3} />
                      </button>
                      <button
                        type="button"
                        className="truncate"
                        onClick={() => onOpenTask(t.id)}
                        style={{
                          flex: 1,
                          textAlign: 'left',
                          fontSize: 14,
                          fontWeight: 500,
                          textDecoration: t.status === 'done' ? 'line-through' : 'none',
                          color: t.status === 'done' ? 'var(--fg-muted)' : 'var(--fg)',
                        }}
                      >
                        {t.title}
                      </button>
                      {t.occurrence && <Repeat2 size={14} aria-label="Recurring" className="repeat-mark" />}
                      <Star size={14} fill="var(--warning)" color="var(--warning)" style={{ flexShrink: 0 }} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Up Next List */}
          <section className="card" style={{ overflow: 'hidden' }}>
            <div className="row-between" style={{ padding: '18px 20px 12px', flexWrap: 'wrap', gap: 10 }}>
              <h2 className="card-title">Up Next</h2>
              <div className="segmented">
                {([['all', 'All Open'], ['today', 'Due Today'], ['high', 'High']] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`seg-btn ${taskFilter === id ? 'active' : ''}`}
                    onClick={() => setTaskFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {openList.length === 0 ? (
              <div style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--fg-muted)', fontSize: 13.5 }}>
                Clear skies — nothing pending here.
              </div>
            ) : (
              <div>
                {openList.slice(0, 6).map((t) => (
                  <div key={t.id} className="task-row">
                    <button
                      type="button"
                      className={`check-circle ${t.status === 'done' ? 'checked' : ''}`}
                      onClick={() => onToggleTask(t.id)}
                      aria-label="Complete task"
                    >
                      <Check size={12} strokeWidth={3} />
                    </button>
                    <button
                      type="button"
                      className="min-w-0"
                      onClick={() => onOpenTask(t.id)}
                      style={{ flex: 1, textAlign: 'left' }}
                    >
                      <div className="truncate" style={{ fontSize: 14, fontWeight: 500 }}>{t.title}</div>
                      <div className="row-wrap" style={{ gap: 7, fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            background:
                              t.priority === 'high' ? 'var(--danger)' : t.priority === 'low' ? 'var(--fg-muted)' : 'var(--warning)',
                          }}
                        />
                        {t.occurrence && <span className="repeat-mark"><Repeat2 size={13} />Recurring</span>}
                        <span>{t.tag}</span>
                        {t.dueDate && <span className="tabular">· {formatShortDate(t.dueDate)}</span>}
                      </div>
                    </button>
                    <div className="task-row-actions">
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => onFocusTask(t.id)}
                        title="Focus on this task"
                      >
                        <Play size={14} fill="currentColor" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="row"
                style={{ gap: 5, fontSize: 12.5, fontWeight: 500, color: 'var(--accent)' }}
                onClick={() => onNavigate('tasks')}
              >
                <span>Open full task board</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </section>
        </div>

        {/* Right Column */}
        <div className="stack-md">
          <section className="card card-pad">
            <div className="card-title-row">
              <h2 className="card-title">Daily Rituals</h2>
              <button
                type="button"
                style={{ fontSize: 12.5, color: 'var(--fg-muted)' }}
                onClick={() => onNavigate('habits')}
              >
                Heatmap
              </button>
            </div>
            <div className="stack-sm">
              {state.habits.map((h) => {
                const done = !!h.history[today];
                const streak = computeStreak(h);
                return (
                  <button
                    key={h.id}
                    type="button"
                    className={`habit-pill ${done ? 'done' : ''}`}
                    onClick={() => onToggleHabit(h.id, today)}
                  >
                    <span className="row min-w-0" style={{ gap: 10 }}>
                      <span className={`check-circle round ${done ? 'checked' : ''}`}>
                        <Check size={12} strokeWidth={3} />
                      </span>
                      <span className="truncate" style={{ fontSize: 13.5, fontWeight: 500 }}>{h.name}</span>
                    </span>
                    <span
                      className="row tabular"
                      style={{
                        gap: 3,
                        fontSize: 12,
                        fontWeight: 600,
                        color: streak > 0 ? 'var(--warning)' : 'var(--fg-muted)',
                        flexShrink: 0,
                      }}
                    >
                      {streak > 0 && <Flame size={13} fill="currentColor" />}
                      {streak}d
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 7-day Focus Rhythm */}
          <section className="card card-pad">
            <div className="card-title-row">
              <h2 className="card-title">Focus Rhythm</h2>
              <span className="tabular" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                {weekBars.reduce((a, b) => a + b.minutes, 0)}m · 7 days
              </span>
            </div>
            <svg viewBox="0 0 280 124" style={{ width: '100%', height: 'auto', display: 'block', overflow: 'hidden' }}>
              {(() => {
                const gy = 94 - (focusGoal / maxWeek) * 80;
                return (
                  <line
                    x1="0"
                    y1={gy}
                    x2="280"
                    y2={gy}
                    stroke="var(--border-strong)"
                    strokeDasharray="3 4"
                    strokeWidth="1"
                  />
                );
              })()}
              {weekBars.map((b, i) => {
                const bw = 24;
                const x = i * 40 + 8;
                const h = Math.max(5, (b.minutes / maxWeek) * 80);
                const y = 94 - h;
                return (
                  <g key={b.dk}>
                    <rect
                      x={x}
                      y={y}
                      width={bw}
                      height={h}
                      rx={6}
                      fill={b.isToday ? 'var(--accent)' : 'var(--accent-soft-strong)'}
                    />
                    <title>{`${formatShortDate(b.dk)}: ${b.minutes}m focused`}</title>
                    <text
                      x={x + bw / 2}
                      y={114}
                      textAnchor="middle"
                      fontSize="12"
                      fontWeight={b.isToday ? '600' : '500'}
                      fill={b.isToday ? 'var(--fg)' : 'var(--fg-muted)'}
                    >
                      {b.day}
                    </text>
                  </g>
                );
              })}
            </svg>
          </section>
        </div>
      </div>
    </div>
  );
};
