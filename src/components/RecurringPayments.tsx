import { useMemo, useState } from 'react';
import { ChevronRight, Plus, Repeat2 } from 'lucide-react';
import type { AppState } from '../types';
import { formatMoney, toDateKey } from '../lib/dates';
import { nextAvailableDate } from '../lib/recurrence';
import { paymentSchedule } from '../lib/payments';
import { removeRecord, restoreRecord } from '../lib/recurrenceActions';
import { frequencies } from '../lib/schedulePreview';
import type { PaymentTarget, PaymentUpdate } from './PaymentDialog';

export function RecurringPayments({ state, onOpen, onNew, onUpdate }: {
  state: AppState;
  onOpen: (target: PaymentTarget) => void;
  onNew: () => void;
  onUpdate: PaymentUpdate;
}) {
  const today = toDateKey();
  const [expanded, setExpanded] = useState(false);
  const { schedules, used, pending, upcoming } = useMemo(() => paymentSchedule(state, today), [state, today]);
  const currency = state.settings.currency;

  return <div className="stack-lg recurring-payments">
    <section className="stack-sm" aria-label="Pending entries">
      <h2 className="card-title">Awaiting confirmation ({pending.length})</h2>
      {!pending.length && <div className="schedule-hint">No entries waiting for confirmation.</div>}
      {pending.map(bill => {
        const income = bill.type === 'income';
        return <div className="card schedule-row" key={bill.id}>
          <div className="stack-sm">
            <strong>{bill.description || bill.category}</strong>
            <span className="schedule-hint">{bill.category} · {bill.date < today ? 'Overdue' : 'Due'} {bill.date}</span>
          </div>
          <strong className="tabular" style={{ color: income ? 'var(--success)' : 'var(--fg)' }}>
            {income ? '+' : '−'}{formatMoney(bill.amount, currency)}
          </strong>
          <div className="row-wrap">
            <button type="button" className="btn btn-secondary" onClick={() => onOpen({ type: 'bill', id: bill.id })}>
              {income ? 'Confirm receipt' : 'Confirm payment'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() =>
              onUpdate(s => removeRecord(s, 'pendingBills', bill.id), 'Entry skipped',
                s => restoreRecord(s, 'pendingBills', bill))}>Skip</button>
          </div>
        </div>;
      })}
    </section>

    <section className="stack-sm" aria-label="Payment schedules">
      <div className="row-between">
        <h2 className="card-title">Schedules</h2>
        <button className="btn btn-primary btn-sm" type="button" onClick={onNew}><Plus size={15} /> New schedule</button>
      </div>
      {!schedules.length && <div className="schedule-hint">Set up a repeating bill or income. You choose when it goes into the ledger.</div>}
      {schedules.map(s => {
        const next = nextAvailableDate(s, used.get(s.id));
        const status = s.status === 'ended' ? 'Ended' : s.status === 'paused' ? 'Paused' : next ? 'Next due ' + next : 'No more dates';
        return <button type="button" className="card card-interactive schedule-row" key={s.id}
          onClick={() => onOpen({ type: 'series', id: s.id })}>
          <span className="stack-sm">
            <strong>{s.template.description || s.template.category}</strong>
            <span className="schedule-hint">{s.kind === 'income' ? 'Income' : 'Expense'} · {formatMoney(s.template.amount, currency)} · {frequencies[s.rule.frequency]}</span>
            <span className="schedule-hint">{status}</span>
          </span>
          <span className="row">
            <span className="badge badge-accent"><Repeat2 size={13} />{s.postingMode === 'automatic' ? 'Automatic' : 'Confirm first'}</span>
            <ChevronRight size={16} />
          </span>
        </button>;
      })}
    </section>

    <section className="stack-sm" aria-label="Upcoming entries">
      <h2 className="card-title">Next 30 days</h2>
      <div className="schedule-hint">{upcoming.length ? 'Projected entries stay out of your totals until posted.' : 'No upcoming entries in the next 30 days.'}</div>
      {upcoming.length > 0 && <div className="card">
        {(expanded ? upcoming : upcoming.slice(0, 6)).map(({ series, date }) =>
          <div className="schedule-row" key={series.id + ':' + date}>
            <div className="stack-sm">
              <strong>{series.template.description || series.template.category}</strong>
              <span className="schedule-hint">{date} · {series.postingMode === 'automatic' ? 'Automatic' : 'Confirm first'}</span>
            </div>
            <span className="tabular">{series.kind === 'income' ? '+' : '−'}{formatMoney(series.template.amount, currency)}</span>
          </div>
        )}
      </div>}
      {upcoming.length > 6 && <button type="button" className="btn btn-secondary" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>{expanded ? 'Show fewer' : 'Show all ' + upcoming.length + ' entries'}</button>}
    </section>
  </div>;
}
