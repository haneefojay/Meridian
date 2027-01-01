import React, { useState } from 'react';
import { Check, Play, Plus, Repeat2, Star, Trash2, X } from 'lucide-react';
import type { Task, TaskPriority, TaskStatus } from '../types';
import { addDays, toDateKey, uid } from '../lib/dates';

interface TaskDrawerProps {
  task: Task;
  onClose: () => void;
  onSchedule: () => void;
  onUpdate: (next: Task) => void;
  onDelete: (taskId: string) => void;
  onFocus: (taskId: string) => void;
}

export const TaskDrawer: React.FC<TaskDrawerProps> = ({
  task,
  onClose,
  onSchedule,
  onUpdate,
  onDelete,
  onFocus,
}) => {
  const [newSub, setNewSub] = useState('');
  const today = toDateKey();
  const subDone = task.subtasks.filter((s) => s.done).length;

  const addSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSub.trim()) return;
    onUpdate({
      ...task,
      subtasks: [...task.subtasks, { id: uid('st'), title: newSub.trim(), done: false }],
    });
    setNewSub('');
  };

  return (
    <div className="backdrop backdrop-drawer" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="drawer-panel task-inspector" role="dialog" aria-modal="true" aria-label="Task inspector">
        <div className="modal-header">
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className={`check-circle ${task.status === 'done' ? 'checked' : ''}`}
              onClick={() =>
                onUpdate({
                  ...task,
                  status: task.status === 'done' ? 'todo' : 'done',
                })
              }
              aria-label="Toggle task complete"
            >
              <Check size={12} strokeWidth={3} />
            </button>
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>Task Inspector</span>
          </div>
          <div className="row" style={{ gap: 4 }}>
            <button
              type="button"
              className="btn-icon"
              onClick={() => onUpdate({ ...task, starred: !task.starred })}
              style={{ color: task.starred ? 'var(--warning)' : undefined }}
              title="Star as top priority"
            >
              <Star size={16} fill={task.starred ? 'currentColor' : 'none'} />
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onFocus(task.id)}>
              <Play size={13} fill="currentColor" />
              <span>Focus</span>
            </button>
            {(!task.occurrence || task.status === 'done') && <button
              type="button"
              className="btn-icon"
              onClick={() => onDelete(task.id)}
              title={task.occurrence ? 'Delete this occurrence' : 'Delete task'}
              style={{ color: 'var(--danger)' }}
            >
              <Trash2 size={16} />
            </button>}
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 20 }} className="stack-lg">
          <div>
            <input
              aria-label="Task title"
              value={task.title}
              onChange={(e) => onUpdate({ ...task, title: e.target.value })}
              style={{
                width: '100%',
                border: 0,
                outline: 'none',
                background: 'transparent',
                fontSize: 19,
                fontWeight: 600,
                letterSpacing: '-0.02em',
                lineHeight: 1.3,
              }}
            />
          </div>

          {(task.occurrence || task.status !== 'done') && <div className="stack-sm">
            {task.occurrence && <div className="schedule-hint">
              Scheduled for {task.occurrence.occurrenceDate}. Edits here affect this task only.
            </div>}
            <div className="row-wrap schedule-actions">
              <button type="button" className="btn btn-secondary" onClick={onSchedule} disabled={!task.occurrence && !task.title.trim()}>
                <Repeat2 size={15} />{task.occurrence ? 'Manage series' : 'Make recurring'}
              </button>
              {task.occurrence && task.status !== 'done' &&
                <button type="button" className="btn btn-ghost" onClick={() => onDelete(task.id)}>Skip this task</button>}
            </div>
          </div>}

          <div className="grid-2" style={{ gap: 12 }}>
            <div>
              <label className="label">Status</label>
              <select
                className="select"
                value={task.status}
                onChange={(e) => onUpdate({ ...task, status: e.target.value as TaskStatus })}
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="done">Done</option>
              </select>
            </div>
            <div>
              <label className="label">Priority</label>
              <select
                className="select"
                value={task.priority}
                onChange={(e) => onUpdate({ ...task, priority: e.target.value as TaskPriority })}
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="inspector-due">Due date</label>
              <input
                className="input"
                type="date" id="inspector-due"
                value={task.dueDate || ''}
                onChange={(e) => onUpdate({ ...task, dueDate: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Project / Tag</label>
              <input
                className="input"
                value={task.tag}
                onChange={(e) => onUpdate({ ...task, tag: e.target.value })}
              />
            </div>
          </div>

          <div className="row-wrap">
            <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>Quick schedule:</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUpdate({ ...task, dueDate: today })}>Today</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUpdate({ ...task, dueDate: addDays(today, 1) })}>Tomorrow</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUpdate({ ...task, dueDate: addDays(today, 7) })}>Next week</button>
          </div>

          <div>
            <label className="label">Notes</label>
            <textarea
              className="textarea"
              rows={4}
              placeholder="Add context, links, or next step…"
              value={task.notes}
              onChange={(e) => onUpdate({ ...task, notes: e.target.value })}
            />
          </div>

          <div>
            <div className="row-between" style={{ marginBottom: 8 }}>
              <span className="label" style={{ margin: 0 }}>Subtasks</span>
              {task.subtasks.length > 0 && (
                <span className="tabular" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                  {subDone}/{task.subtasks.length}
                </span>
              )}
            </div>
            {task.subtasks.length > 0 && (
              <div className="progress-track" style={{ marginBottom: 12 }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.round((subDone / task.subtasks.length) * 100)}%`,
                    background: 'var(--accent)',
                  }}
                />
              </div>
            )}

            <div className="stack-sm" style={{ marginBottom: 10 }}>
              {task.subtasks.map((st) => (
                <div key={st.id} className="row" style={{ gap: 10 }}>
                  <button
                    type="button"
                    aria-label={`Toggle ${st.title}`}
                    className={`check-circle sm ${st.done ? 'checked' : ''}`}
                    onClick={() =>
                      onUpdate({
                        ...task,
                        subtasks: task.subtasks.map((s) => (s.id === st.id ? { ...s, done: !s.done } : s)),
                      })
                    }
                  >
                    <Check size={10} strokeWidth={3} />
                  </button>
                  <span
                    style={{
                      flex: 1,
                      fontSize: 13.5,
                      textDecoration: st.done ? 'line-through' : 'none',
                      color: st.done ? 'var(--fg-muted)' : 'var(--fg)',
                    }}
                  >
                    {st.title}
                  </span>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: 26, height: 26 }}
                    onClick={() =>
                      onUpdate({
                        ...task,
                        subtasks: task.subtasks.filter((s) => s.id !== st.id),
                      })
                    }
                    aria-label="Remove subtask"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={addSubtask} className="row" style={{ gap: 8 }}>
              <input
                className="input"
                placeholder="Add a subtask…"
                value={newSub}
                onChange={(e) => setNewSub(e.target.value)}
              />
              <button type="submit" className="btn btn-secondary" aria-label="Add subtask">
                <Plus size={15} />
              </button>
            </form>
          </div>
        </div>

        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid var(--border-subtle)',
            fontSize: 12,
            color: 'var(--fg-muted)',
          }}
          className="row-between tabular"
        >
          <span>Focused so far: {task.focusedMin || 0}m</span>
          <span>Est. {task.estimateMin || 30}m</span>
        </div>
      </div>
    </div>
  );
};
