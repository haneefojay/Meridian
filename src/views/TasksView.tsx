import React, { useMemo, useState } from 'react';
import { Archive, Check, Columns3, List, Play, Plus, Repeat2, Search, Star } from 'lucide-react';
import { frequencies } from '../lib/schedulePreview';
import { nextTaskDate, taskScheduleDates } from '../lib/taskRecurrence';
import type { AppState, TaskPriority, TaskStatus } from '../types';
import { formatShortDate } from '../lib/dates';

interface TasksViewProps {
  state: AppState;
  onManage: (id: string) => void;
  onRestore: (id: string) => void;
  onToggleTask: (id: string) => void;
  onStarTask: (id: string) => void;
  onOpenTask: (id: string) => void;
  onFocusTask: (id: string) => void;
  onMoveStatus: (id: string, status: TaskStatus) => void;
  onClearDone: () => void;
  onOpenNewTask: (defaultStatus?: TaskStatus, recurring?: boolean) => void;
}

export const TasksView: React.FC<TasksViewProps> = ({
  state, onManage, onRestore,
  onToggleTask,
  onStarTask,
  onOpenTask,
  onFocusTask,
  onMoveStatus,
  onClearDone,
  onOpenNewTask,
}) => {
  const { tasks, archivedTasks } = state;
  const [viewMode, setViewMode] = useState<'list' | 'board' | 'recurring' | 'archive'>('list');
  const archive = viewMode === 'archive';
  const recurring = viewMode === 'recurring';
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [sortBy, setSortBy] = useState<'priority' | 'due' | 'newest'>('priority');
  const [search, setSearch] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropCol, setDropCol] = useState<TaskStatus | null>(null);

  const doneCount = tasks.filter((t) => t.status === 'done').length;

  const filtered = useMemo(() => {
    if (viewMode === 'recurring') return [];
    let list = [...(archive ? archivedTasks : tasks)];
    if (viewMode === 'list' && statusFilter !== 'all') list = list.filter((t) => t.status === statusFilter);
    if (priorityFilter !== 'all') list = list.filter((t) => t.priority === priorityFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.tag.toLowerCase().includes(q) ||
          t.notes.toLowerCase().includes(q)
      );
    }
    const pw: Record<string, number> = { high: 0, medium: 1, low: 2 };
    if (archive) {
      list.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
    } else if (sortBy === 'priority') {
      list.sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || pw[a.priority] - pw[b.priority]);
    } else if (sortBy === 'due') {
      list.sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
    } else {
      list.sort((a, b) => b.createdAt - a.createdAt);
    }
    return list;
  }, [tasks, archivedTasks, archive, viewMode, statusFilter, priorityFilter, sortBy, search]);

  const used = useMemo(() => recurring ? taskScheduleDates(state) : null, [recurring, state]);
  const schedules = !recurring ? [] : state.recurrenceSeries.filter(s => s.kind === 'task').filter(s =>
    (priorityFilter === 'all' || s.template.priority === priorityFilter) &&
    [s.template.title, s.template.tag, s.template.notes].some(value => value.toLowerCase().includes(search.trim().toLowerCase()))
  );

  const priorityBadge = (p: TaskPriority) => (
    <span className={`badge ${p === 'high' ? 'badge-danger' : p === 'low' ? 'badge-muted' : 'badge-warning'}`}>
      {p.charAt(0).toUpperCase() + p.slice(1)}
    </span>
  );

  const cols: Array<{ id: TaskStatus; label: string; dot: string }> = [
    { id: 'todo', label: 'To Do', dot: 'var(--fg-muted)' },
    { id: 'in_progress', label: 'In Progress', dot: 'var(--info)' },
    { id: 'done', label: 'Done', dot: 'var(--success)' },
  ];

  return (
    <div className="page-wrap stack-lg">
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Tasks</h1>
          <p className="page-sub tabular">{tasks.length - doneCount} active · {doneCount} completed</p>
        </div>
        <div className="row-wrap">
          {!recurring && !archive && doneCount > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClearDone}>
              Clear done
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => onOpenNewTask('todo', recurring)}>
            <Plus size={15} /> {recurring ? 'New series' : 'New Task'}
          </button>
        </div>
      </div>

      <div className="segmented task-modes" role="group" aria-label="Task view">
        {([['list', 'List', List], ['board', 'Board', Columns3], ['recurring', 'Recurring', Repeat2], ['archive', 'Archive', Archive]] as const)
          .map(([mode, label, Icon]) => (
            <button key={mode} type="button" className={`seg-btn ${viewMode === mode ? 'active' : ''}`}
              aria-pressed={viewMode === mode} onClick={() => setViewMode(mode)}>
              <Icon size={14} /> {label}
            </button>
          ))}
      </div>

      {/* Filters */}
      <div className="row-wrap" style={{ gap: 10 }}>
        <div style={{ position: 'relative', flex: '1 1 220px' }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--fg-muted)' }} />
          <input
            className="input"
            style={{ paddingLeft: 36 }}
            aria-label="Filter tasks"
            placeholder="Filter by title, project, or note…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select aria-label="Filter by priority" className="select" style={{ width: 'auto', flex: '1 1 130px', minWidth: 0 }} value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}>
          <option value="all">All priorities</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        {!archive && !recurring && <select aria-label="Sort tasks" className="select" style={{ width: 'auto', flex: '1 1 130px', minWidth: 0 }} value={sortBy} onChange={(e) => setSortBy(e.target.value as 'priority' | 'due' | 'newest')}>
          <option value="priority">Sort: Priority</option>
          <option value="due">Sort: Due date</option>
          <option value="newest">Sort: Newest</option>
        </select>}
      </div>

      {recurring ? (
        <section className="stack-sm" aria-label="Recurring schedules">
          {schedules.length === 0 && <div className="card card-pad schedule-hint">
            {search || priorityFilter !== 'all' ? 'No series match this filter.' : 'Choose New series to schedule a repeating task.'}
          </div>}
          {schedules.map(series => {
            const next = nextTaskDate(series, used?.get(series.id));
            const status = series.status === 'ended' ? 'Ended' : series.status === 'paused' ? 'Paused' :
              next ? 'Next due ' + next : 'No more dates';
            return <button key={series.id} type="button" className="card card-interactive schedule-row"
              onClick={() => onManage(series.id)}>
              <span className="stack-sm">
                <strong>{series.template.title}</strong>
                <span className="schedule-hint">{series.template.tag} · {status}</span>
              </span>
              <span className="badge badge-accent"><Repeat2 size={13} />{frequencies[series.rule.frequency]}</span>
            </button>;
          })}
        </section>
      ) : archive ? (
        <section className="stack-sm" aria-label="Archived tasks">
          {filtered.length === 0 && <div className="card card-pad schedule-hint">
            {archivedTasks.length ? 'No archived tasks match this filter.' : 'Tasks you clear with Clear done will appear here.'}
          </div>}
          {filtered.map(t => (
            <div key={t.id} className="card schedule-row">
              <div className="stack-sm">
                <strong>{t.title}</strong>
                <span className="schedule-hint">
                  {t.occurrence && <>Scheduled {t.occurrence.occurrenceDate} · </>}
                  {t.completedAt != null ? 'Completed ' + new Date(t.completedAt).toLocaleDateString() : 'Completion date unknown'}
                  {t.focusedMin > 0 && ' · ' + t.focusedMin + 'm focused'}
                </span>
              </div>
              <button type="button" className="btn btn-secondary" aria-label={'Restore ' + t.title}
                onClick={() => onRestore(t.id)}>Restore</button>
            </div>
          ))}
        </section>
      ) : viewMode === 'list' ? (
        <div className="stack-md">
          <div className="row-wrap">
            {([['all', 'All'], ['todo', 'To Do'], ['in_progress', 'In Progress'], ['done', 'Done']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`badge ${statusFilter === id ? 'badge-accent' : 'badge-muted'}`}
                style={{ padding: '6px 12px', fontSize: 12.5 }}
                onClick={() => setStatusFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="card" style={{ overflow: 'hidden' }}>
            {filtered.length === 0 ? (
              <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--fg-muted)', fontSize: 14 }}>
                No tasks match this filter.
              </div>
            ) : (
              filtered.map((t) => {
                const subDone = t.subtasks.filter((s) => s.done).length;
                return (
                  <div key={t.id} className="task-row">
                    <button
                      type="button"
                      className={`check-circle ${t.status === 'done' ? 'checked' : ''}`}
                      onClick={() => onToggleTask(t.id)}
                      aria-label="Toggle complete"
                    >
                      <Check size={12} strokeWidth={3} />
                    </button>
                    <button
                      type="button"
                      className="min-w-0"
                      style={{ flex: 1, textAlign: 'left' }}
                      onClick={() => onOpenTask(t.id)}
                    >
                      <div className="row" style={{ gap: 8 }}>
                        <span
                          className="truncate"
                          style={{
                            fontSize: 14,
                            fontWeight: 500,
                            textDecoration: t.status === 'done' ? 'line-through' : 'none',
                            color: t.status === 'done' ? 'var(--fg-muted)' : 'var(--fg)',
                          }}
                        >
                          {t.title}
                        </span>
                        {t.status === 'in_progress' && <span className="badge badge-info">Active</span>}
                      </div>
                      <div className="row-wrap tabular" style={{ gap: 8, fontSize: 12, color: 'var(--fg-muted)', marginTop: 3 }}>
                        {t.occurrence && <span className="repeat-mark"><Repeat2 size={13} />Recurring</span>}
                        <span>{t.tag}</span>
                        {t.dueDate && <span>· {formatShortDate(t.dueDate)}</span>}
                        {t.subtasks.length > 0 && <span>· {subDone}/{t.subtasks.length} subtasks</span>}
                        {t.focusedMin > 0 && <span>· {t.focusedMin}m focused</span>}
                      </div>
                    </button>
                    <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                      <span className="hide-mobile">{priorityBadge(t.priority)}</span>
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => onStarTask(t.id)}
                        style={{ color: t.starred ? 'var(--warning)' : undefined }}
                        title="Star priority"
                      >
                        <Star size={15} fill={t.starred ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon hide-mobile"
                        onClick={() => onFocusTask(t.id)}
                        title="Focus on task"
                      >
                        <Play size={14} fill="currentColor" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="grid-kanban">
          {cols.map((col) => {
            const colTasks = filtered.filter((t) => t.status === col.id);
            return (
              <div
                key={col.id}
                className={`kanban-col ${dropCol === col.id ? 'drag-over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropCol(col.id);
                }}
                onDragLeave={() => setDropCol(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropCol(null);
                  if (dragId) onMoveStatus(dragId, col.id);
                  setDragId(null);
                }}
              >
                <div className="row-between" style={{ padding: '4px 6px 12px' }}>
                  <span className="row" style={{ gap: 8, fontSize: 13.5, fontWeight: 600 }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: col.dot }} />
                    {col.label}
                  </span>
                  <span className="tabular" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{colTasks.length}</span>
                </div>

                <div className="stack-sm">
                  {colTasks.map((t) => {
                    const subDone = t.subtasks.filter((s) => s.done).length;
                    return (
                      <div
                        key={t.id}
                        role="button"
                        tabIndex={0}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenTask(t.id);
                          }
                        }}
                        draggable
                        onDragStart={() => setDragId(t.id)}
                        onDragEnd={() => {
                          setDragId(null);
                          setDropCol(null);
                        }}
                        onClick={() => onOpenTask(t.id)}
                        className="kanban-card"
                        style={{ opacity: dragId === t.id ? 0.45 : 1 }}
                      >
                        <div className="row-between" style={{ alignItems: 'flex-start', gap: 8 }}>
                          <span
                            style={{
                              fontSize: 14,
                              fontWeight: 500,
                              lineHeight: 1.35,
                              textDecoration: t.status === 'done' ? 'line-through' : 'none',
                              color: t.status === 'done' ? 'var(--fg-muted)' : 'var(--fg)',
                            }}
                          >
                            {t.title}
                          </span>
                          {t.starred && <Star size={14} fill="var(--warning)" color="var(--warning)" style={{ flexShrink: 0, marginTop: 2 }} />}
                        </div>
                        <div className="row-between" style={{ marginTop: 12, flexWrap: 'wrap', gap: 6 }}>
                          <div className="row" style={{ gap: 6 }}>
                            {priorityBadge(t.priority)}
                            <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{t.tag}</span>
                          </div>
                          {t.dueDate && <span className="tabular" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{formatShortDate(t.dueDate)}</span>}
                        </div>
                        {t.occurrence && <span className="repeat-mark"><Repeat2 size={13} />Recurring</span>}
                        {t.subtasks.length > 0 && (
                          <div className="row" style={{ gap: 8, marginTop: 10 }}>
                            <div className="progress-track" style={{ flex: 1, height: 5 }}>
                              <div
                                className="progress-fill"
                                style={{
                                  width: `${Math.round((subDone / t.subtasks.length) * 100)}%`,
                                  background: 'var(--accent)',
                                }}
                              />
                            </div>
                            <span className="tabular" style={{ fontSize: 11.5, color: 'var(--fg-muted)' }}>
                              {subDone}/{t.subtasks.length}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {col.id !== 'done' && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ width: '100%', marginTop: 10 }}
                    onClick={() => onOpenNewTask(col.id)}
                  >
                    <Plus size={14} /> Add task
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
