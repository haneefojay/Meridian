import { useId } from 'react';
import { frequencies, type ScheduleDraft, type schedulePreview } from '../lib/schedulePreview';

const calendarLabel = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function RecurrenceEditor({ draft, onChange, preview, optional = false, converting = false, money = false }: {
  draft: ScheduleDraft;
  onChange: (value: ScheduleDraft) => void;
  preview: ReturnType<typeof schedulePreview>;
  optional?: boolean;
  converting?: boolean;
  money?: boolean;
}) {
  const id = useId();
  return <div className="stack-sm schedule-fields">
    <div className="grid-2" style={{ gap: 10 }}>
      <div>
        <label className="label" htmlFor={id + '-repeat'}>Repeat</label>
        <select id={id + '-repeat'} className="select" value={draft.frequency}
          onChange={e => onChange({ ...draft, frequency: e.target.value as ScheduleDraft['frequency'] })}>
          {optional && <option value="">Does not repeat</option>}
          {Object.entries(frequencies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={id + '-start'}>{draft.frequency ? 'Start date' : money ? 'Date' : 'Due date'}</label>
        <input className="input" type="date" id={id + '-start'} value={draft.startDate}
          max="9999-12-31" required={money || !!draft.frequency} onChange={e => onChange({ ...draft, startDate: e.target.value })} />
      </div>
    </div>
    {draft.frequency && <>
      <div>
        <label className="label" htmlFor={id + '-end'}>End date (optional, inclusive)</label>
        <input className="input" type="date" id={id + '-end'} min={draft.startDate} max="9999-12-31"
          value={draft.endDate} onChange={e => onChange({ ...draft, endDate: e.target.value })} />
      </div>
      {preview.error ? <span className="schedule-error" role="alert">{preview.error}</span> :
        <div role="status" className="schedule-hint">
          <div>Scheduled dates</div>
          <div className="schedule-dates tabular">
            {preview.dates.map(day => <time key={day} dateTime={day}>{calendarLabel.format(new Date(day))}</time>)}
          </div>
          {converting && <div>This task keeps its progress and becomes due on the first date shown.</div>}
          {!money && preview.count > 1 && <div>{preview.count} scheduled tasks through today.</div>}
          {draft.frequency === 'monthly' && Number(draft.startDate.slice(-2)) > 28 &&
            <div>Shorter months use their last day.</div>}
        </div>}
    </>}
  </div>;
}
