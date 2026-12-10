import { colorForCategory, monthLabel } from '@finance-os/shared';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { shortDate, usd } from '../format';

type Tx = {
  id: string;
  merchant: string;
  amount: string;
  transactionDate: string;
  transactionType: string;
  account?: { name: string } | null;
};

export type PanelCategory = {
  categoryId: string;
  name: string;
  spent: string;
  limit: string;
  hasBudget: boolean;
};

/** Side panel listing one category's expenses for the selected month. */
export function CategoryTransactionsPanel({
  category,
  month,
  onClose,
}: {
  category: PanelCategory;
  month: string;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Tx[] | null>(null);
  const [error, setError] = useState('');
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    setRows(null);
    setError('');
    api
      .listTransactions({ month, range: 'monthly', category: category.name, type: 'expense' })
      .then((data) => live && setRows(data as Tx[]))
      .catch((err) => live && setError(err instanceof Error ? err.message : 'Could not load transactions'));
    return () => {
      live = false;
    };
  }, [category.name, month]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const spent = Number(category.spent);
  const limit = Number(category.limit);
  const pct = category.hasBudget && limit > 0 ? Math.min((spent / limit) * 100, 100) : 0;
  const total = (rows ?? []).reduce((sum, row) => sum + Number(row.amount), 0);
  const biggest = rows && rows.length > 0 ? Math.max(...rows.map((row) => Number(row.amount))) : 0;

  return (
    <div className="ctp-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside className="ctp" role="dialog" aria-modal="true" aria-label={`${category.name} transactions`}>
        <header className="ctp-head">
          <div>
            <span className="ctp-kicker">{monthLabel(month)}</span>
            <h2>
              <span className="swatch" style={{ background: colorForCategory(category.name) }} />
              {category.name}
            </h2>
          </div>
          <button ref={closeRef} type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>

        <div className="ctp-summary">
          <strong>{usd(category.spent)}</strong>
          <span className="muted">{category.hasBudget ? `of ${usd(category.limit)} budget` : 'spent · no budget'}</span>
          {category.hasBudget && (
            <div className={`ctp-bar${spent > limit ? ' over' : ''}`} aria-hidden="true">
              <span style={{ width: `${pct}%`, background: spent > limit ? undefined : colorForCategory(category.name) }} />
            </div>
          )}
        </div>

        {error ? (
          <p className="error">{error}</p>
        ) : !rows ? (
          <p className="loading-line">Loading transactions…</p>
        ) : rows.length === 0 ? (
          <p className="empty-state">No {category.name} transactions in {monthLabel(month)}.</p>
        ) : (
          <>
            <p className="ctp-count muted">
              {rows.length} transaction{rows.length === 1 ? '' : 's'} · {usd(total)}
              {Math.abs(total - spent) >= 0.01 && ' (includes accounts the budget leaves out)'}
            </p>
            <ul className="ctp-list">
              {rows.map((row) => (
                <li key={row.id}>
                  <div className="ctp-main">
                    <strong>{row.merchant}</strong>
                    <span className="muted">
                      {shortDate(row.transactionDate)}
                      {row.account?.name ? ` · ${row.account.name}` : ''}
                    </span>
                  </div>
                  <div className="ctp-amt">
                    {usd(row.amount)}
                    <span className="ctp-mini" aria-hidden="true">
                      <span style={{ width: `${biggest ? (Number(row.amount) / biggest) * 100 : 0}%` }} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        <footer className="ctp-foot">
          <Link to="/transactions" className="secondary ctp-link">
            Open Transactions
          </Link>
        </footer>
      </aside>
    </div>
  );
}
