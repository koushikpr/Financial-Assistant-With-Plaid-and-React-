import { FormEvent, useEffect, useState } from 'react';
import { api } from '../api';
import { BudgetHealthDonuts } from '../charts/BudgetHealthDonuts';
import { usd } from '../format';

type Snapshot = {
  categoryId: string;
  categoryName: string;
  limitAmount: string;
  spent: string;
  remaining: string;
  percentUsed: number;
  projectedMonthEnd: string;
  status: string;
};

type Review = {
  surplus: string;
  excess: string;
  net: string;
  status: 'surplus' | 'excess' | 'even';
  setCount: number;
};

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function BudgetsPage() {
  const [data, setData] = useState<{
    month: string;
    snapshots: Snapshot[];
    review: Review;
  } | null>(null);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [panel, setPanel] = useState(false);
  const [notice, setNotice] = useState('');

  async function reload() {
    const [budgets, cats] = await Promise.all([api.listBudgets(), api.listCategories()]);
    setData(budgets as never);
    setCategories(cats as never);
  }

  useEffect(() => {
    void reload();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await api.createBudget({
      categoryId: form.get('categoryId'),
      month: form.get('month'),
      limitAmount: form.get('limitAmount'),
    });
    event.currentTarget.reset();
    setPanel(false);
    setNotice('Budget saved');
    await reload();
  }

  if (!data) return <p>Loading…</p>;

  const reviewLabel =
    data.review.status === 'surplus'
      ? 'Net surplus'
      : data.review.status === 'excess'
        ? 'Net excess'
        : 'Net even';

  return (
    <div className="stack">
      {notice && (
        <div className="flash-toast" role="status">
          {notice}
        </div>
      )}
      <div className="page-toolbar">
        <div>
          <h1 className="page-title">Budgets</h1>
          <p className="period">Period {data.month}</p>
        </div>
        <div className="tx-icon-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="Save budget"
            title="Save budget"
            onClick={() => setPanel((open) => !open)}
          >
            <PlusIcon />
          </button>
          {panel && (
            <div className="tx-toast" role="dialog" aria-label="Save budget">
              <div className="tx-toast-head">
                <strong>Save budget</strong>
                <button type="button" className="icon-btn" aria-label="Close" onClick={() => setPanel(false)}>
                  ×
                </button>
              </div>
              <form className="stack" onSubmit={onSubmit}>
                <label>
                  Category
                  <select name="categoryId" required>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Month
                  <input name="month" defaultValue={data.month} required />
                </label>
                <label>
                  Limit
                  <input name="limitAmount" placeholder="400.00" required />
                </label>
                <button className="primary">Save</button>
              </form>
            </div>
          )}
        </div>
      </div>

      <article className="card budget-health-card budget-health-fill">
        <h2>Budget health</h2>
        <BudgetHealthDonuts items={data.snapshots} variant="row" />
      </article>

      {data.review.setCount > 0 && (
        <section className="grid cards-3" aria-label="Monthly budget review">
          <article className="card">
            <div className="label">Monthly surplus</div>
            <div className="metric healthy">{usd(data.review.surplus)}</div>
            <p className="muted">Left under set limits</p>
          </article>
          <article className="card">
            <div className="label">Monthly excess</div>
            <div className="metric watch">{usd(data.review.excess)}</div>
            <p className="muted">Spent over set limits</p>
          </article>
          <article className="card">
            <div className="label">{reviewLabel}</div>
            <div className={`metric ${data.review.status === 'excess' ? 'watch' : 'healthy'}`}>
              {usd(data.review.net)}
            </div>
            <p className="muted">
              {data.review.status === 'even'
                ? 'Limits and spend match'
                : data.review.status === 'surplus'
                  ? 'Under budget overall'
                  : 'Over budget overall'}
            </p>
          </article>
        </section>
      )}
    </div>
  );
}
