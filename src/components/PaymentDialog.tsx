import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { AppState } from '../types';
import { formatMoney, toDateKey } from '../lib/dates';
import { parseAmount } from '../lib/money';
import {
  changePaymentSeries, editTransaction,
  type PaymentChange, type PaymentSeries, type PendingPayment,
} from '../lib/payments';
import { nextAvailableDate, usedDates } from '../lib/recurrence';
import { confirmBill } from '../lib/recurrenceActions';
import { frequencies } from '../lib/schedulePreview';
import { PaymentForm } from './PaymentForm';

export type PaymentTarget = { type: 'bill' | 'transaction' | 'series'; id: string };
export type PaymentUpdate = (action: (state: AppState) => AppState, message: string, undo?: (state: AppState) => AppState) => void;

export function PaymentDialog({ state, target, onClose, onUpdate }: {
  state: AppState;
  target: PaymentTarget;
  onClose: () => void;
  onUpdate: PaymentUpdate;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const bill = target.type === 'bill' && state.pendingBills.find(t => t.id === target.id);
  const transaction = target.type === 'transaction' && state.transactions.find(t => t.id === target.id);
  const series = target.type === 'series' && state.recurrenceSeries.find(s => s.id === target.id);
  const currency = state.settings.currency;
  const title = bill ? (bill.type === 'income' ? 'Confirm receipt' : 'Confirm payment') :
    transaction ? 'Edit transaction' : editing ? 'Edit future entries' : 'Payment schedule';

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  const save: PaymentUpdate = (action, message) => {
    try {
      onUpdate(action, message);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update this entry.');
    }
  };

  return <dialog className="modal-panel series-dialog" ref={dialog} aria-labelledby="money-title" onCancel={onClose}>
    <div className="modal-header">
      <h3 id="money-title">{title}</h3>
      <button type="button" className="btn-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
    </div>
    <div className="modal-body stack-md">
      {bill ? <ConfirmPayment bill={bill} currency={currency} onSave={save} /> :
        transaction ? <>
          {transaction.occurrence && <div className="schedule-hint">
            Only this {transaction.type} will change. Its original scheduled date is {transaction.occurrence.occurrenceDate}.
          </div>}
          <PaymentForm transaction={transaction} currency={currency} onSave={entry =>
            save(s => editTransaction(s, transaction.id, entry, Date.now()), 'Transaction updated')} />
        </> : series && series.kind !== 'task' ? <>
          <strong>{series.template.description || series.template.category} · {series.kind}</strong>
          {editing ? <>
            <div className="schedule-hint">Posted and pending entries keep their original details.</div>
            <PaymentForm series={series} used={usedDates(state, 'payments').get(series.id)} currency={currency}
              onSave={(entry, repeat) => {
                if (repeat) save(s => changePaymentSeries(s, series.id, { type: 'edit', entry, repeat }, Date.now()), 'Schedule updated');
              }} />
          </> : <ScheduleActions series={series} state={state} onEdit={() => setEditing(true)} onSave={save} />}
        </> : <div role="alert">This entry is no longer available.</div>}
      {error && <span role="alert" className="schedule-error">{error}</span>}
    </div>
  </dialog>;
}

function ConfirmPayment({ bill, currency, onSave }: {
  bill: PendingPayment; currency: AppState['settings']['currency']; onSave: PaymentUpdate;
}) {
  const [amountText, setAmount] = useState(String(bill.amount));
  const [date, setDate] = useState(toDateKey());
  const amount = parseAmount(amountText, bill.amount);
  const income = bill.type === 'income';
  return <form className="stack-md payment-form" onSubmit={e => {
    e.preventDefault();
    if (!date || !amount || date > toDateKey()) return;
    onSave(s => confirmBill(s, bill.occurrence.occurrenceKey, { amount, date }, Date.now()),
      income ? 'Income recorded' : 'Expense recorded');
  }}>
    <div>
      <strong>{bill.description || bill.category}</strong>
      <div className="schedule-hint">{formatMoney(bill.amount, currency)} scheduled for {bill.date}</div>
    </div>
    <div>
      <label htmlFor="actual-amount" className="label">Actual amount ({currency})</label>
      <input className="input" id="actual-amount" inputMode="decimal" value={amountText} required
        onChange={e => setAmount(e.target.value)} />
      {!amount && <div className="schedule-error" role="alert">Enter a positive amount with up to two decimal places.</div>}
    </div>
    <div>
      <label className="label" htmlFor="actual-date">{income ? 'Date received' : 'Date paid'}</label>
      <input className="input" type="date" id="actual-date" required max={toDateKey()} value={date}
        onChange={e => setDate(e.target.value)} />
    </div>
    <div className="schedule-hint">This records one transaction in Meridian. No money is transferred.</div>
    <button className="btn btn-primary" disabled={!amount || !date} type="submit">{income ? 'Mark received' : 'Mark paid'}</button>
  </form>;
}

function ScheduleActions({ series, state, onSave, onEdit }: {
  series: PaymentSeries; state: AppState; onSave: PaymentUpdate; onEdit: () => void;
}) {
  const used = usedDates(state, 'payments').get(series.id);
  const next = nextAvailableDate(series, used, toDateKey());
  const automatic = series.postingMode === 'automatic';
  const amount = formatMoney(series.template.amount, state.settings.currency);
  const paused = series.status === 'paused';
  const ended = series.status === 'ended';
  const apply = (change: PaymentChange, message: string) =>
    onSave(s => changePaymentSeries(s, series.id, change, Date.now()), message);

  return <>
    <div className="stack-sm schedule-hint">
      <div>{amount} · {frequencies[series.rule.frequency]} · {automatic ? 'Automatic' : 'Confirmation required'}</div>
      <div>Starts {series.rule.startDate}{series.rule.endDate && ' · Ends ' + series.rule.endDate}</div>
      <div>{ended ? 'Ended' : paused ? 'Paused' : next ? 'Next due ' + next : 'No more dates'}</div>
    </div>
    {!ended && <>
      <button type="button" className="btn btn-primary" onClick={onEdit}>Edit future entries</button>
      <div className="row-wrap">
        {(paused || next) && <button type="button" className="btn btn-secondary" onClick={() => {
          if (paused && automatic && nextAvailableDate(series, used, toDateKey()) === toDateKey() &&
              !window.confirm('Resuming will post ' + amount + ' to the ledger today. Continue?')) return;
          apply({ type: paused ? 'active' : 'paused' }, paused ? 'Schedule resumed' : 'Schedule paused');
        }}>{paused ? 'Resume schedule' : 'Pause schedule'}</button>}
        {next && !paused && <button type="button" className="btn btn-secondary" onClick={() => {
          if (window.confirm('Skip the entry for ' + next + '? Other dates will stay unchanged.')) {
            apply({ type: 'skip', date: next }, 'Skipped ' + next);
          }
        }}>Skip next</button>}
        <button type="button" className="btn btn-danger" onClick={() => {
          if (window.confirm('Permanently end this schedule? Posted and pending entries will be kept.')) {
            apply({ type: 'ended' }, 'Schedule ended');
          }
        }}>End schedule</button>
      </div>
      <div className="schedule-hint">Resuming skips paused dates and starts again from today. Existing entries are kept.</div>
    </>}
  </>;
}
