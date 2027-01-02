import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Pencil, Plus, Repeat2, Search, Trash2, X } from 'lucide-react';
import type { AppState } from '../types';
import { EXPENSE_CATEGORIES, downloadFile, formatMoney, formatMonthLabel, formatShortDate, shiftMonthKey, toMonthKey } from '../lib/dates';
import { sumAmounts } from '../lib/money';
import { transactionsCsv } from '../lib/payments';
import { PaymentDialog, type PaymentTarget, type PaymentUpdate } from '../components/PaymentDialog';
import { RecurringPayments } from '../components/RecurringPayments';
import { getMonthFinance } from '../lib/metrics';
import { CashflowChart, DonutChart } from '../components/Charts';

interface FinanceViewProps {
  state: AppState;
  onOpenNewTx: (recurring?: boolean) => void;
  onUpdate: PaymentUpdate;
  onDeleteTx: (id: string) => void;
  onUpdateBudget: (category: string, limit: number) => void;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  state,
  onOpenNewTx,
  onUpdate,
  onDeleteTx,
  onUpdateBudget,
}) => {
  const [monthKey, setMonthKey] = useState(toMonthKey());
  const [tab, setTab] = useState<'overview' | 'ledger' | 'recurring'>('overview');
  const [target, setTarget] = useState<PaymentTarget | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [search, setSearch] = useState('');
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [budgetVal, setBudgetVal] = useState('');

  const summary = useMemo(() => getMonthFinance(state, monthKey), [state, monthKey]);
  const totalBudget = sumAmounts(Object.values(state.budgets));

  const ledger = useMemo(() => {
    let list = state.transactions.filter((t) => t.date && t.date.startsWith(monthKey));
    if (typeFilter !== 'all') list = list.filter((t) => t.type === typeFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((t) => t.description.toLowerCase().includes(q) || t.category.toLowerCase().includes(q));
    }
    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [state.transactions, monthKey, typeFilter, search]);

  const exportCsv = () => {
    downloadFile(`meridian-finance-${monthKey}.csv`, transactionsCsv(state, monthKey), 'text/csv');
  };

  return (
    <div className="page-wrap stack-lg">
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Finance</h1>
          <p className="page-sub">{tab === 'recurring' ? 'Recurring bills and income' : formatMonthLabel(monthKey) + ' overview'}</p>
        </div>
        {tab !== 'recurring' && <div className="row-wrap">
          <div className="segmented" style={{ padding: 2 }}>
            <button type="button" className="btn-icon" style={{ width: 30, height: 30 }} onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))} aria-label="Previous month">
              <ChevronLeft size={16} />
            </button>
            <span className="tabular" style={{ fontSize: 12.5, fontWeight: 500, padding: '0 8px' }}>
              {formatMonthLabel(monthKey, true)} {monthKey.slice(0, 4)}
            </span>
            <button type="button" className="btn-icon" style={{ width: 30, height: 30 }} onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))} aria-label="Next month">
              <ChevronRight size={16} />
            </button>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv}>
            <Download size={14} /> CSV
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onOpenNewTx()}>
            <Plus size={15} /> Add Entry
          </button>
        </div>}
      </div>

      {/* KPI Strip */}
      {tab !== 'recurring' && <div className="grid-kpi">
        <div className="kpi-card">
          <div className="kpi-label">Income</div>
          <div className="kpi-value truncate" style={{ color: 'var(--success)', fontSize: 'clamp(16px, 4.6vw, 22px)' }}>
            {formatMoney(summary.income, state.settings.currency)}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Expenses</div>
          <div className="kpi-value truncate" style={{ fontSize: 'clamp(16px, 4.6vw, 22px)' }}>
            {formatMoney(summary.expense, state.settings.currency)}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Net Cashflow</div>
          <div className="kpi-value truncate" style={{ fontSize: 'clamp(16px, 4.6vw, 22px)' }}>
            {formatMoney(summary.net, state.settings.currency, true)}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Budget Used</div>
          <div className="kpi-value" style={{ fontSize: 'clamp(18px, 4.8vw, 24px)' }}>
            {totalBudget > 0 ? Math.round((summary.expense / totalBudget) * 100) : 0}%
          </div>
        </div>
      </div>}

      <div className="segmented finance-tabs" role="group" aria-label="Finance view">
        {([['overview', 'Charts & Budgets'], ['ledger', `Transactions (${summary.count})`], ['recurring', 'Recurring']] as const)
          .map(([key, label]) => <button type="button" key={key} className={`seg-btn ${tab === key ? 'active' : ''}`}
            aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}
      </div>

      {tab !== 'recurring' && state.pendingBills.length > 0 && (
        <button type="button" className="payment-impact row" onClick={() => setTab('recurring')}>
          <Repeat2 size={16} /> {state.pendingBills.length} awaiting confirmation · Review
        </button>
      )}
      {tab === 'recurring' ? (
        <RecurringPayments state={state} onOpen={setTarget} onNew={() => onOpenNewTx(true)} onUpdate={onUpdate} />
      ) : tab === 'overview' ? (
        <div className="stack-lg">
          <div className="grid-today-main">
            <section className="card card-pad">
              <div className="card-title-row">
                <h2 className="card-title">6-Month Cashflow</h2>
                <div className="row" style={{ gap: 12, fontSize: 12, color: 'var(--fg-muted)' }}>
                  <span className="row" style={{ gap: 5 }}>
                    <span style={{ width: 9, height: 9, borderRadius: 3, background: 'var(--success)' }} /> Income
                  </span>
                  <span className="row" style={{ gap: 5 }}>
                    <span style={{ width: 9, height: 9, borderRadius: 3, background: 'var(--chart-3)' }} /> Expense
                  </span>
                </div>
              </div>
              <CashflowChart state={state} monthKey={monthKey} />
            </section>

            <section className="card card-pad">
              <h2 className="card-title" style={{ marginBottom: 14 }}>Spending Breakdown</h2>
              <DonutChart
                byCategory={summary.byCategory}
                totalExpense={summary.expense}
                currency={state.settings.currency}
              />
            </section>
          </div>

          <section className="card card-pad">
            <div className="card-title-row">
              <div>
                <h2 className="card-title">Monthly Category Budgets</h2>
                <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--fg-muted)' }}>Click any limit to update</p>
              </div>
              <span className="tabular" style={{ fontSize: 12.5, color: 'var(--fg-muted)' }}>
                {formatMoney(summary.expense, state.settings.currency)} / {formatMoney(totalBudget, state.settings.currency)}
              </span>
            </div>
            <div className="grid-2" style={{ gap: '16px 24px' }}>
              {EXPENSE_CATEGORIES.map((cat) => {
                const spent = summary.byCategory[cat.id] || 0;
                const limit = Number(state.budgets[cat.id]) || 0;
                const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
                const color =
                  limit > 0 && spent > limit ? 'var(--danger)' : limit > 0 && pct >= 80 ? 'var(--warning)' : `var(${cat.colorVar})`;
                return (
                  <div key={cat.id} className="stack-sm" style={{ gap: 6 }}>
                    <div className="row-between" style={{ fontSize: 13 }}>
                      <span style={{ fontWeight: 500 }}>{cat.id}</span>
                      <span className="tabular" style={{ color: 'var(--fg-muted)', fontSize: 12.5 }}>
                        {formatMoney(spent, state.settings.currency)} /{' '}
                        <button
                          type="button"
                          style={{ textDecoration: 'underline', textDecorationStyle: 'dotted', color: 'var(--fg-secondary)' }}
                          onClick={() => {
                            setEditingCat(cat.id);
                            setBudgetVal(String(limit));
                          }}
                        >
                          {formatMoney(limit, state.settings.currency)}
                        </button>
                      </span>
                    </div>
                    <div className="progress-track" style={{ height: 7 }}>
                      <div className="progress-fill" style={{ width: `${Math.min(100, pct)}%`, background: color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <div className="stack-md">
          <div className="row-wrap" style={{ gap: 10 }}>
            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--fg-muted)' }} />
              <input className="input" style={{ paddingLeft: 36 }} placeholder="Search transactions…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select className="select" style={{ width: 'auto' }} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | 'income' | 'expense')}>
              <option value="all">All types</option>
              <option value="income">Income</option>
              <option value="expense">Expenses</option>
            </select>
          </div>
          <div className="card" style={{ overflow: 'hidden' }}>
            {ledger.length === 0 ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--fg-muted)' }}>No transactions for this period.</div>
            ) : (
              ledger.map((t) => (
                <div key={t.id} className="task-row row-between payment-row">
                  <div className="min-w-0">
                    <div className="truncate" style={{ fontSize: 14, fontWeight: 500 }}>{t.description || t.category}</div>
                    <div className="tabular" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{t.category} · {formatShortDate(t.date)}</div>
                    {t.occurrence && <button type="button" className="repeat-mark" onClick={() => setTarget({ type: 'series', id: t.occurrence!.seriesId })}>
                      <Repeat2 size={13} /> Scheduled {t.occurrence.occurrenceDate}
                    </button>}
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <span
                      className="tabular"
                      style={{ fontSize: 14, fontWeight: 600, color: t.type === 'income' ? 'var(--success)' : 'var(--fg)' }}
                    >
                      {t.type === 'income' ? '+' : '-'}{formatMoney(t.amount, state.settings.currency)}
                    </span>
                    <button type="button" className="btn-icon" onClick={() => setTarget({ type: 'transaction', id: t.id })}
                      aria-label={'Edit ' + (t.description || t.category)} title="Edit this entry">
                      <Pencil size={14} />
                    </button>
                    <button type="button" className="btn-icon" onClick={() => onDeleteTx(t.id)}
                      aria-label={'Delete ' + (t.description || t.category)} title="Delete this entry">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {target && <PaymentDialog state={state} target={target} onClose={() => setTarget(null)} onUpdate={onUpdate} />}

      {editingCat && (
        <div className="backdrop" onClick={(e) => e.target === e.currentTarget && setEditingCat(null)}>
          <div className="modal-panel" style={{ maxWidth: 380 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Budget — {editingCat}</h3>
              <button type="button" className="btn-icon" onClick={() => setEditingCat(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <form
              className="modal-body stack-md"
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateBudget(editingCat, Math.max(0, Number(budgetVal) || 0));
                setEditingCat(null);
              }}
            >
              <div>
                <label className="label">Monthly limit</label>
                <input autoFocus className="input tabular" type="number" min={0} step="any" value={budgetVal} onChange={(e) => setBudgetVal(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>Update Budget</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
