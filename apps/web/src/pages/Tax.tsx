import { FormEvent, useEffect, useState } from 'react';
import { api } from '../api';
import { shortDate, usd } from '../format';

type Reserve = {
  ytdTax: string;
  setAside: string;
  remaining: string;
  surplus: string;
  percent: number;
  funded: boolean;
  accountNames: string[];
};

type Estimate = {
  federalRate: number;
  stateCode: string | null;
  stateName: string | null;
  stateRate: number;
  combinedRate: number;
  monthIncome: string;
  ytdIncome: string;
  monthFederal: string;
  monthState: string;
  monthTotal: string;
  monthNet: string;
  ytdFederal: string;
  ytdState: string;
  ytdTotal: string;
  ytdNet: string;
  annualizedIncome: string;
  annualizedFederal: string;
  annualizedState: string;
  annualizedTotal: string;
  annualizedNet: string;
};

type Deposit = {
  id: string;
  merchant: string;
  amount: string;
  date: string;
  account: string | null;
  categoryId: string | null;
  categoryName: string | null;
  excludeFromTax: boolean;
};
type Category = { id: string; name: string };
type StateOption = { code: string; name: string; rate: number };

function pct(rate: number) {
  return `${(rate * 100).toFixed(2)}%`;
}

export function TaxPage() {
  const [data, setData] = useState<{
    month: string;
    year: string;
    estimate: Estimate;
    reserve: Reserve;
    deposits: Deposit[];
    ytdDeposits: Deposit[];
    states: StateOption[];
    taxState: string | null;
    taxStateRate: number | null;
  } | null>(null);
  const [stateCode, setStateCode] = useState('');
  const [customRate, setCustomRate] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState('');

  async function reload() {
    const [value, cats] = await Promise.all([api.getTax(), api.listCategories()]);
    setCategories(cats as Category[]);
    setData(value as NonNullable<typeof data>);
    setStateCode(value.taxState ?? '');
    setCustomRate(
      value.taxStateRate == null ? '' : String(Number((value.taxStateRate * 100).toFixed(4))),
    );
  }

  useEffect(() => {
    reload().catch((err) => setError(err instanceof Error ? err.message : 'Could not load tax'));
  }, []);

  async function saveState(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.patchSettings({
        taxState: stateCode,
        taxStateRate: customRate.trim() === '' ? null : Number(customRate),
      });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save state tax');
    } finally {
      setSaving(false);
    }
  }

  function isIncomeCategory(categoryId: string) {
    const name = categories.find((item) => item.id === categoryId)?.name ?? '';
    return /income|payroll|salary|wage/i.test(name);
  }

  async function setCategory(row: Deposit, categoryId: string) {
    if (!categoryId || row.categoryId === categoryId) return;
    setSavingId(row.id);
    setError('');
    try {
      const incomeLike = isIncomeCategory(categoryId);
      await api.confirmCategory(row.id, categoryId);
      await api.patchTransaction(row.id, {
        transactionType: incomeLike ? 'income' : 'expense',
        excludeFromTax: !incomeLike,
      });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update category');
    } finally {
      setSavingId(null);
    }
  }

  async function setExcluded(row: Deposit, excludeFromTax: boolean) {
    setSavingId(row.id);
    setError('');
    try {
      await api.patchTransaction(row.id, { excludeFromTax });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update tax inclusion');
    } finally {
      setSavingId(null);
    }
  }

  if (!data) return error ? <p className="error">{error}</p> : <p>Loading…</p>;
  const est = data.estimate;
  const reserve = data.reserve ?? {
    ytdTax: est.ytdTotal,
    setAside: '0.00',
    remaining: est.ytdTotal,
    surplus: '0.00',
    percent: 0,
    funded: false,
    accountNames: [] as string[],
  };
  const selected = data.states.find((item) => item.code === stateCode);
  const reserveLabel = reserve.accountNames[0] ?? 'Wells Fargo';
  const counted = data.ytdDeposits.filter((row) => !row.excludeFromTax);

  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Tax</h1>
        <p className="period">
          {data.year} year to date · All income deposits · {pct(est.federalRate)} federal estimate
        </p>
      </div>
      {error && <p className="error">{error}</p>}

      <form className="card row" onSubmit={saveState}>
        <label>
          State tax
          <select value={stateCode} onChange={(event) => setStateCode(event.target.value)}>
            <option value="">Choose a state</option>
            {data.states.map((state) => (
              <option key={state.code} value={state.code}>
                {state.name} ({pct(state.rate)})
              </option>
            ))}
          </select>
        </label>
        <label>
          Custom state rate %
          <input
            value={customRate}
            onChange={(event) => setCustomRate(event.target.value)}
            placeholder={selected ? String(Number((selected.rate * 100).toFixed(4))) : '0'}
          />
        </label>
        <button className="primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save tax settings'}
        </button>
      </form>

      <section className="stat-strip" aria-label="Tax estimates">
        <article className="card">
          <div className="label">YTD income</div>
          <div className="metric">{usd(est.ytdIncome)}</div>
          <p className="muted">
            {counted.length} counted · This month {usd(est.monthIncome)}
          </p>
        </article>
        <article className="card">
          <div className="label">Federal (30%)</div>
          <div className="metric">{usd(est.ytdFederal)}</div>
          <p className="muted">This month {usd(est.monthFederal)}</p>
        </article>
        <article className="card">
          <div className="label">{est.stateName ? `${est.stateName} tax` : 'State tax'}</div>
          <div className="metric">{usd(est.ytdState)}</div>
          <p className="muted">{pct(est.stateRate)} · This month {usd(est.monthState)}</p>
        </article>
        <article className="card">
          <div className="label">Net after tax</div>
          <div className="metric healthy">{usd(est.ytdNet)}</div>
          <p className="muted">Combined {pct(est.combinedRate)} · This month {usd(est.monthNet)}</p>
        </article>
      </section>

      <section className="stat-strip" aria-label="YTD tax vs set aside">
        <article className="card">
          <div className="label">YTD tax</div>
          <div className="metric">{usd(reserve.ytdTax)}</div>
          <p className="muted">Federal {usd(est.ytdFederal)} · State {usd(est.ytdState)}</p>
        </article>
        <article className="card">
          <div className="label">Set aside</div>
          <div className="metric">{usd(reserve.setAside)}</div>
          <p className="muted">{reserveLabel} balance</p>
        </article>
        <article className="card">
          <div className="label">{reserve.funded ? 'Surplus' : 'Still to set aside'}</div>
          <div className={`metric ${reserve.funded ? 'healthy' : 'watch'}`}>
            {usd(reserve.funded ? reserve.surplus : reserve.remaining)}
          </div>
          <div className="progress">
            <span style={{ width: `${Math.min(reserve.percent, 100)}%` }} />
          </div>
          <p className="muted">{reserve.percent}% of YTD tax in {reserveLabel}</p>
        </article>
        <article className="card">
          <div className="label">YTD income</div>
          <div className="metric">{usd(est.ytdIncome)}</div>
          <p className="muted">{data.year} · {counted.length} counted</p>
        </article>
      </section>

      <article className="card">
        <h2>Income deposits {data.year}</h2>
        <p className="muted">
          All year-to-date income. Change the category or exclude a deposit so it is not taxed.
          Zelle, PayPal, and Venmo stay out automatically. These are estimates, not a tax filing.
        </p>
        {data.ytdDeposits.length === 0 ? (
          <p className="empty-state">No income deposits in {data.year} yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Source</th>
                <th>Account</th>
                <th>Amount</th>
                <th>Category</th>
                <th>Tax</th>
              </tr>
            </thead>
            <tbody>
              {data.ytdDeposits.map((row) => (
                <tr key={row.id} className={row.excludeFromTax ? 'tax-excluded' : undefined}>
                  <td>{shortDate(row.date)}</td>
                  <td>
                    <strong>{row.merchant}</strong>
                  </td>
                  <td>{row.account ?? '—'}</td>
                  <td>{usd(row.amount)}</td>
                  <td>
                    <span className={row.categoryId ? 'category-pill' : 'category-pill uncategorized'}>
                      {row.categoryName ?? 'Uncategorized'}
                      <select
                        aria-label={`Set category for ${row.merchant}`}
                        value={row.categoryId ?? ''}
                        disabled={savingId === row.id}
                        onChange={(event) => setCategory(row, event.target.value)}
                      >
                        <option value="" disabled>
                          Choose a category
                        </option>
                        {categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                      </select>
                    </span>
                  </td>
                  <td>
                    <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                      <span className={row.excludeFromTax ? 'muted' : undefined}>
                        {row.excludeFromTax ? 'Excluded' : 'Counted'}
                      </span>
                      <button
                        type="button"
                        className="secondary"
                        disabled={savingId === row.id}
                        onClick={() => setExcluded(row, !row.excludeFromTax)}
                      >
                        {row.excludeFromTax ? 'Include' : 'Exclude'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </div>
  );
}
