import { useEffect, useMemo, useRef, useState } from 'react';
import { Repeat2, X } from 'lucide-react';
import type { AppState, Task, TaskPriority } from '../types';
import { toDateKey, uid } from '../lib/dates';
import {
  changeTaskSeries, nextTaskDate, startTaskSeries, taskScheduleDates, taskTemplate,
  type ScheduleChange, type TaskSeries,
} from '../lib/taskRecurrence';
import { RecurrenceEditor } from './RecurrenceEditor';
import { confirmBackfill, frequencies, schedulePreview, type ScheduleDraft } from '../lib/schedulePreview';

type Target = { series: TaskSeries; task?: Task } | { series?: undefined; task: Task };

export function TaskSeriesDialog({ target, state, onClose, onSave }: {
  target: Target;
  state: AppState;
  onClose: () => void;
  onSave: (action: (s: AppState) => AppState, message: string) => void;
}) {
  const { series, task } = target;
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'manage' | 'future' | 'both' | 'create'>(series ? 'manage' : 'create');
  const [draft, setDraft] = useState<ScheduleDraft>({
    frequency: series?.rule.frequency ?? 'daily',
    startDate: series?.rule.startDate ?? (task?.dueDate || toDateKey()),
    endDate: series?.rule.endDate ?? '',
  });
  const [fields, setFields] = useState(() => series ? series.template : taskTemplate(target.task));
  const [error, setError] = useState('');
  const used = useMemo(() => series && taskScheduleDates(state).get(series.id), [series, state]);
  const preview = schedulePreview(draft, !!series, used);
  const next = series && nextTaskDate(series, used);
  const paused = series?.status === 'paused';
  const ended = series?.status === 'ended';

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  function apply(change: ScheduleChange, message: string) {
    if (!series) return;
    try {
      onSave(s => changeTaskSeries(s, series.id, change, Date.now()), message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update this schedule.');
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const latest = schedulePreview(draft, !!series, used);
    if (latest.error) {
      setError(latest.error);
      return;
    }
    const { rule } = latest;
    if (!rule || !fields.title.trim()) return;
    if (!series) {
      if (!confirmBackfill(latest, true)) return;
      const id = uid('series');
      onSave(s => startTaskSeries(s, id, rule, fields, Date.now(), target.task.id), 'Task now repeats');
      return;
    }
    const template = { ...fields, title: fields.title.trim(), tag: fields.tag.trim() || 'Personal',
      subtasks: mode === 'future' ? fields.subtasks.map(t => t.trim()).filter(Boolean) : fields.subtasks };
    apply({ type: 'edit', rule, template, includeTaskId: mode === 'both' ? task?.id : undefined }, 'Schedule updated');
  }

  return <dialog className="modal-panel task-series-dialog" ref={dialog} aria-labelledby="schedule-heading"
    onCancel={onClose} onClick={e => {
      if (e.target !== e.currentTarget) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) onClose();
    }}>
    <div className="modal-header">
      <h3 id="schedule-heading" className="row"><Repeat2 size={17} />{mode === 'create' ? 'Make recurring' : 'Recurring task'}</h3>
      <button type="button" className="btn-icon" onClick={onClose} aria-label="Close schedule"><X size={18} /></button>
    </div>
    <div className="modal-body stack-md">
      {series && mode === 'manage' ? <>
        <div className="stack-sm">
          <strong>{series.template.title}</strong>
          <div className="row-wrap">
            <span className="badge badge-accent">{frequencies[series.rule.frequency]}</span>
            <span>{ended ? 'Ended' : paused ? 'Paused' : next ? 'Next due ' + next : 'No more dates'}</span>
          </div>
          <div className="schedule-hint">Starts {series.rule.startDate}{series.rule.endDate && ' · Ends ' + series.rule.endDate}</div>
        </div>
        {!ended && <>
          <div className="stack-sm">
            {task && task.status !== 'done' && <button className="btn btn-primary" onClick={() => {
              setFields(taskTemplate(task));
              setMode('both');
            }}>Edit this and future tasks</button>}
            <button className="btn btn-secondary" onClick={() => setMode('future')}>Edit future tasks</button>
          </div>
          <div className="row-wrap">
            {(paused || next) && <button className="btn btn-secondary" onClick={() =>
              apply({ type: paused ? 'active' : 'paused' }, paused ? 'Series resumed' : 'Series paused')}>
              {paused ? 'Resume series' : 'Pause series'}
            </button>}
            {next && !paused && <button className="btn btn-secondary" onClick={() => {
              if (window.confirm('Skip the task scheduled for ' + next + '? Other dates will stay unchanged.')) {
                apply({ type: 'skip', date: next }, 'Skipped ' + next);
              }
            }}>Skip next</button>}
            <button className="btn btn-danger" onClick={() => {
              if (window.confirm('Permanently end this series? Existing tasks and their history will be kept.')) {
                apply({ type: 'ended' }, 'Series ended');
              }
            }}>End series</button>
          </div>
          <div className="schedule-hint">{paused ? 'Resuming skips paused dates and starts again from today.' :
            'Pausing or ending keeps all existing tasks and their progress.'}</div>
        </>}
      </> : <form className="stack-md" onSubmit={submit}>
        {series ? <>
          <div className="schedule-hint">{mode === 'both'
            ? 'Changes apply to this open task and new tasks. This task keeps its due date and progress. New tasks start with its checklist unchecked.'
            : 'Only newly generated tasks use these details. Existing tasks keep their current values.'}
            {paused && ' This series stays paused until you resume it.'}</div>
          <div>
            <label className="label" htmlFor="series-title">Task title</label>
            <input autoFocus className="input" id="series-title" required value={fields.title}
              onChange={e => setFields({ ...fields, title: e.target.value })} />
          </div>
          <div className="grid-2">
            <div>
              <label className="label" htmlFor="series-priority">Priority</label>
              <select className="select" id="series-priority" value={fields.priority}
                onChange={e => setFields({ ...fields, priority: e.target.value as TaskPriority })}>
                <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="series-tag">Project / Tag</label>
              <input className="input" id="series-tag" value={fields.tag} onChange={e => setFields({ ...fields, tag: e.target.value })} />
            </div>
          </div>
          <label className="row"><input type="checkbox" checked={fields.starred}
            onChange={e => setFields({ ...fields, starred: e.target.checked })} /> Star as top priority</label>
          <div>
            <label className="label" htmlFor="series-notes">Notes</label>
            <textarea className="textarea" id="series-notes" rows={2} value={fields.notes}
              onChange={e => setFields({ ...fields, notes: e.target.value })} />
          </div>
          {mode === 'future' && <div>
            <label className="label" htmlFor="series-subtasks">Subtasks (one per line)</label>
            <textarea className="textarea" id="series-subtasks" rows={3} value={fields.subtasks.join('\n')}
              onChange={e => setFields({ ...fields, subtasks: e.target.value.split('\n') })} />
          </div>}
        </> : <strong>{fields.title}</strong>}
        <RecurrenceEditor draft={draft} onChange={value => { setDraft(value); setError(''); }} preview={preview} converting={!series} />
        <button className="btn btn-primary" type="submit" disabled={!fields.title.trim() || !!preview.error}>
          {series ? 'Save changes' : 'Start series'}
        </button>
      </form>}
      {error && <div role="alert" className="schedule-error">{error}</div>}
    </div>
  </dialog>;
}
