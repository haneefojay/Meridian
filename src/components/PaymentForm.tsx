import { useState } from 'react';
import Decimal from 'decimal.js';
import type { CurrencyCode, Transaction } from '../types';
import { EXPENSE_CATEGORIES, formatMoney, INCOME_CATEGORIES, toDateKey } from '../lib/dates';
import { parseAmount } from '../lib/money';
import { isCalendarDay } from '../lib/recurrence';
import type { PaymentEntry, PaymentSeries, RepeatPayment } from '../lib/payments';
import { schedulePreview, type ScheduleDraft } from '../lib/schedulePreview';
import { RecurrenceEditor } from './RecurrenceEditor';

interface PaymentFormProps {
  currency: CurrencyCode;
  recurring?: boolean;
  active?: boolean;
  series?: PaymentSeries;
  transaction?: Transaction;
  used?: Set<string>;
  onSave: (entry: PaymentEntry, repeat?: RepeatPayment) => void;
}

export function PaymentForm({ currency, recurring, active = true, series, transaction, used, onSave }: PaymentFormProps) {
  const original = series?.template ?? transaction;
  const [type, setType] = useState<Transaction['type']>(series?.kind ?? transaction?.type ?? 'expense');
  const [amountText, setAmountText] = useState(original ? String(original.amount) : '');
  const [category, setCategory] = useState(original?.category ?? 'Food');
  const [description, setDescription] = useState(original?.description ?? '');
  const [draft, setDraft] = useState<ScheduleDraft>({
    startDate: series?.rule.startDate ?? transaction?.date ?? toDateKey(),
    frequency: series?.rule.frequency ?? (recurring ? 'monthly' : ''),
    endDate: series?.rule.endDate ?? '',
  });
  const [automatic, setAutomatic] = useState(series?.postingMode === 'automatic');
  const [error, setError] = useState('');
  if (!active) return null;
  const amount = parseAmount(amountText, original?.amount);
  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES.map(c => c.id);
  const preview = schedulePreview(draft, !!series, used);
  const maxDate = transaction?.occurrence && transaction.date <= toDateKey() ? toDateKey() : '9999-12-31';

  function impact(plan: typeof preview) {
    if (!plan.rule || !amount || series?.status === 'paused') return '';
    const count = series ? Number(plan.dates[0] === toDateKey()) : plan.count;
    if (!count) return '';
    const total = new Decimal(amount).times(count);
    const display = total.eq(total.toNumber()) ? formatMoney(total.toNumber(), currency) : currency + ' ' + total.toFixed();
    return `${count} ${count === 1 ? 'entry' : 'entries'} through today totaling ${display} will be ${automatic ? 'posted to the ledger' : 'added for confirmation'}.`;
  }

  const previewImpact = impact(preview);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!amount || !isCalendarDay(draft.startDate)) return;
    const latest = schedulePreview(draft, !!series, used);
    if (latest.error) {
      setError(latest.error);
      return;
    }
    const summary = impact(latest);
    if (summary && (automatic || latest.dates[0] < toDateKey()) && !window.confirm(summary + ' Continue?')) return;
    onSave({ type, amount, category, date: draft.startDate, description: description === original?.description ? description : description.trim() },
      latest.rule ? { rule: latest.rule, postingMode: automatic ? 'automatic' : 'confirm' } : undefined);
  }

  return <form onSubmit={submit} className="stack-md payment-form">
    {!original && <div className="segmented" role="group" aria-label="Entry type">
      {(['expense', 'income'] as const).map(kind =>
        <button key={kind} type="button" aria-pressed={type === kind} className={`seg-btn ${type === kind ? 'active' : ''}`}
          onClick={() => {
            if (type === kind) return;
            setType(kind);
            setCategory(kind === 'expense' ? 'Food' : 'Salary');
            setAutomatic(false);
          }}>{kind === 'expense' ? 'Expense' : 'Income'}</button>
      )}
    </div>}
    <div className="grid-2" style={{ gap: 10 }}>
      <div>
        <label className="label" htmlFor="payment-amount">Amount ({currency})</label>
        <input id="payment-amount" autoFocus className="input tabular" inputMode="decimal" required
          placeholder="0.00" value={amountText} onChange={e => setAmountText(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="payment-category">Category</label>
        <select id="payment-category" className="select" value={category} onChange={e => setCategory(e.target.value)}>
          {!categories.includes(category) && <option value={category}>{category}</option>}
          {categories.map(c => <option key={c}>{c}</option>)}
        </select>
      </div>
    </div>
    {amountText && !amount && <span role="alert" className="schedule-error">Enter a positive amount with up to two decimal places.</span>}
    <div>
      <label className="label" htmlFor="payment-description">Note (optional)</label>
      <input id="payment-description" className="input" placeholder="e.g. Rent, freelance income" value={description}
        onChange={e => setDescription(e.target.value)} />
    </div>
    {transaction ? <div>
      <label className="label" htmlFor="payment-date">Date</label>
      <input id="payment-date" type="date" className="input" required max={maxDate} value={draft.startDate}
        onChange={e => setDraft({ ...draft, startDate: e.target.value })} />
    </div> : <RecurrenceEditor money draft={draft} preview={preview} optional={!series}
      onChange={value => {
        setDraft(value);
        setError('');
        if (!value.frequency) setAutomatic(false);
      }} />}
    {draft.frequency && <div className="stack-sm">
      <label className="timer-option">
        <span>Post automatically when due</span>
        <input type="checkbox" checked={automatic} onChange={e => setAutomatic(e.target.checked)} />
      </label>
      <div className="schedule-hint">
        {automatic ? 'Due entries go straight to your ledger, including missed dates when Meridian reopens. No money is transferred.' :
          'Due entries wait in Finance → Recurring until you confirm them.'}
        {series?.status === 'paused' && ' This schedule stays paused until you resume it.'}
      </div>
      {previewImpact && <div className="payment-impact" role="status">{previewImpact}</div>}
    </div>}
    {error && <span role="alert" className="schedule-error">{error}</span>}
    <button type="submit" className="btn btn-primary" disabled={!!preview.error || !amount || !draft.startDate}>
      {original ? 'Save changes' : draft.frequency ? 'Save schedule' : type === 'income' ? 'Record Income' : 'Record Expense'}
    </button>
  </form>;
}
