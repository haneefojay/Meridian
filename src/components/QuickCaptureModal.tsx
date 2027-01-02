import React, { useState } from 'react';
import { X } from 'lucide-react';
import { RecurrenceEditor } from './RecurrenceEditor';
import { confirmBackfill, schedulePreview, type ScheduleDraft } from '../lib/schedulePreview';
import { PaymentForm } from './PaymentForm';
import type { PaymentEntry, RepeatPayment } from '../lib/payments';
import type { CurrencyCode, RecurrenceRule, TaskPriority, TaskStatus } from '../types';
import { toDateKey } from '../lib/dates';

interface QuickCaptureProps {
  initialTab?: 'task' | 'note' | 'expense';
  defaultStatus?: TaskStatus;
  recurring?: boolean;
  onClose: () => void;
  onAddTask: (data: { title: string; priority: TaskPriority; dueDate: string; tag: string; status: TaskStatus }, rule?: RecurrenceRule) => void;
  onAddNote: (data: { title: string; tag: string; content: string }) => void;
  currency: CurrencyCode;
  onAddTx: (data: PaymentEntry, repeat?: RepeatPayment) => void;
}

export const QuickCaptureModal: React.FC<QuickCaptureProps> = ({
  initialTab = 'task',
  defaultStatus = 'todo',
  recurring,
  onClose,
  onAddTask,
  onAddNote,
  onAddTx,
  currency,
}) => {
  const [tab, setTab] = useState<'task' | 'note' | 'expense'>(initialTab);
  const today = toDateKey();

  // Task state
  const [tTitle, setTTitle] = useState('');
  const [tPriority, setTPriority] = useState<TaskPriority>('medium');
  const [schedule, setSchedule] = useState<ScheduleDraft>({
    startDate: today, frequency: recurring && initialTab === 'task' ? 'daily' : '', endDate: '',
  });
  const preview = schedulePreview(schedule);
  const [tTag, setTTag] = useState('Personal');

  // Note state
  const [nTitle, setNTitle] = useState('');
  const [nTag, setNTag] = useState('Personal');
  const [nContent, setNContent] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (tab === 'task') {
      if (!tTitle.trim()) return;
      // A suspended form can cross midnight before the user submits it.
      const latest = schedulePreview(schedule);
      if (latest.error || !confirmBackfill(latest)) return;
      onAddTask({ title: tTitle.trim(), priority: tPriority, dueDate: schedule.startDate,
        tag: tTag.trim() || 'Personal', status: defaultStatus }, latest.rule);
    } else if (tab === 'note') {
      if (!nTitle.trim()) return;
      onAddNote({ title: nTitle.trim(), tag: nTag, content: nContent });
    }
    onClose();
  };

  return (
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel" role="dialog" aria-modal="true" aria-label="Quick capture">
        <div className="modal-header">
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Quick Capture</h3>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body stack-md">
          <div className="segmented" style={{ width: '100%' }}>
            {(['task', 'note', 'expense'] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={`seg-btn ${tab === k ? 'active' : ''}`}
                style={{ flex: 1, justifyContent: 'center', textTransform: 'capitalize' }}
                onClick={() => setTab(k)}
              >
                {k === 'expense' ? 'Money' : k}
              </button>
            ))}
          </div>

          {tab !== 'expense' && <form onSubmit={handleSubmit} className="stack-md">
            {tab === 'task' && (
              <>
                <div>
                  <label className="label" htmlFor="capture-task">Task</label>
                  <input
                    autoFocus
                    className="input"
                    id="capture-task"
                    placeholder="What needs to move forward?"
                    value={tTitle}
                    onChange={(e) => setTTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="grid-2" style={{ gap: 10 }}>
                  <div>
                    <label className="label" htmlFor="capture-priority">Priority</label>
                    <select id="capture-priority" className="select" value={tPriority} onChange={(e) => setTPriority(e.target.value as TaskPriority)}>
                      <option value="high">High priority</option>
                      <option value="medium">Medium priority</option>
                      <option value="low">Low priority</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="capture-tag" className="label">Tag / Area</label>
                    <input id="capture-tag" className="input" value={tTag} onChange={(e) => setTTag(e.target.value)} placeholder="Work, Life, Health…" />
                  </div>
                </div>
                <RecurrenceEditor draft={schedule} onChange={setSchedule} preview={preview} optional />
                {schedule.frequency && !preview.error && <span className="schedule-hint">
                  Tasks appear in To Do on their scheduled dates. Manage the series in Tasks → Recurring.
                </span>}
                <button type="submit" disabled={!!preview.error} className="btn btn-primary" style={{ width: '100%', padding: '11px' }}>
                  {schedule.frequency ? 'Save recurring task' : 'Save Task'}
                </button>
              </>
            )}

            {tab === 'note' && (
              <>
                <div>
                  <label className="label">Title</label>
                  <input
                    autoFocus
                    className="input"
                    placeholder="Note title…"
                    value={nTitle}
                    onChange={(e) => setNTitle(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="label">Folder</label>
                  <select className="select" value={nTag} onChange={(e) => setNTag(e.target.value)}>
                    <option>Personal</option>
                    <option>Ideas</option>
                    <option>Work</option>
                    <option>Journal</option>
                    <option>Learning</option>
                  </select>
                </div>
                <div>
                  <label className="label">Content (Markdown)</label>
                  <textarea
                    className="textarea"
                    rows={5}
                    placeholder="Capture the thought before it fades…"
                    value={nContent}
                    onChange={(e) => setNContent(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '11px' }}>
                  Save Note
                </button>
              </>
            )}

          </form>}
          <PaymentForm active={tab === 'expense'} currency={currency} recurring={recurring && initialTab === 'expense'}
            onSave={(entry, repeat) => { onAddTx(entry, repeat); onClose(); }} />
        </div>
      </div>
    </div>
  );
};
