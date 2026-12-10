import { colorForCategory, monthLabel, monthsBack } from '@finance-os/shared';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { BudgetHealthGrid } from '../charts/BudgetHealthGrid';
import { CategoryTransactionsPanel, type PanelCategory } from './CategoryTransactionsPanel';
import { usd } from '../format';

type RowStatus = 'healthy' | 'watch' | 'near_limit' | 'over' | 'unbudgeted';

type BudgetRow = {
  categoryId: string;
  name: string;
  isCustom: boolean;
  hasBudget: boolean;
  limit: string;
  spent: string;
  remaining: string;
  percentUsed: number;
  status: RowStatus;
  projectedMonthEnd: string;
  lastMonthSpent: string;
  expectedFromSubscriptions?: string;
};

type Overview = {
  month: string;
  previousMonth: string;
  isCurrentMonth: boolean;
  isPastMonth: boolean;
  dayOfMonth: number;
  daysInMonth: number;
  rows: BudgetRow[];
  totals: { budgeted: string; spentOnBudgeted: string; remaining: string; spentTotal: string };
  uncategorizedSpent: string;
  review: { surplus: string; excess: string; net: string; status: 'surplus' | 'excess' | 'even'; setCount: number };
  budgetCount: number;
  previousBudgetCount: number;
};

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function nextMonthKey(month: string) {
  const [year = 1970, mon = 1] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, mon, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function errorText(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

function BudgetInput({
  row,
  disabled,
  onCommit,
}: {
  row: BudgetRow;
  disabled: boolean;
  onCommit: (row: BudgetRow, value: string) => void;
}) {
  const initial = row.hasBudget ? String(Number(row.limit)) : '';
  return (
    <label className="money-input">
      <span aria-hidden="true">$</span>
      <input
        key={`${row.categoryId}-${row.limit}`}
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        placeholder="Set limit"
        aria-label={`Monthly budget for ${row.name}`}
        defaultValue={initial}
        disabled={disabled}
        onBlur={(event) => onCommit(row, event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') {
            event.currentTarget.value = initial;
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

export function BudgetsPage() {
  const thisMonth = currentMonthKey();
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<PanelCategory | null>(null);
  const closePanel = useCallback(() => setSelected(null), []);

  const monthOptions = useMemo(() => [nextMonthKey(thisMonth), ...monthsBack(thisMonth, 12).reverse()], [thisMonth]);

  const load = useCallback(async (target: string) => {
    setData((await api.getBudgetOverview(target)) as Overview);
  }, []);

  useEffect(() => {
    setError('');
    load(month).catch((err) => setError(errorText(err, 'Could not load budgets')));
  }, [month, load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function run(id: string | null, action: () => Promise<void>) {
    setError('');
    setBusyId(id);
    try {
      await action();
      await load(month);
    } catch (err) {
      setError(errorText(err, 'Something went wrong'));
    } finally {
      setBusyId(null);
    }
  }

  function commitBudget(row: BudgetRow, raw: string) {
    const value = raw.trim();
    const current = row.hasBudget ? Number(row.limit) : 0;
    const next = value === '' ? 0 : Number(value);
    if (!Number.isFinite(next) || next < 0) {
      setError('Enter a budget of $0 or more.');
      return;
    }
    if (next === current) return;
    void run(row.categoryId, async () => {
      await api.createBudget({ categoryId: row.categoryId, month, limitAmount: next.toFixed(2) });
      setNotice(next === 0 ? `Removed the ${row.name} budget` : `${row.name} budget set to ${usd(next)}`);
    });
  }

  async function copyFromPrevious() {
    if (!data) return;
    await run(null, async () => {
      const result = await api.copyBudgets({ fromMonth: data.previousMonth, toMonth: month });
      setNotice(
        result.copied > 0
          ? `Copied ${result.copied} budget${result.copied === 1 ? '' : 's'} from ${monthLabel(data.previousMonth)}`
          : 'Nothing new to copy',
      );
    });
  }

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const name = String(formData.get('name') ?? '').trim();
    const limit = Number(String(formData.get('limit') ?? '').trim() || 0);
    if (!name) return;
    if (!Number.isFinite(limit) || limit < 0) {
      setError('Enter a budget of $0 or more.');
      return;
    }
    await run('new', async () => {
      const created = (await api.createCategory({ name })) as { id: string };
      if (limit > 0) await api.createBudget({ categoryId: created.id, month, limitAmount: limit.toFixed(2) });
      form.reset();
      setAdding(false);
      setNotice(limit > 0 ? `Added ${name} with a ${usd(limit)} budget` : `Added the ${name} category`);
    });
  }

  async function renameCategory(row: BudgetRow, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim();
    if (!name || name === row.name) {
      setRenamingId(null);
      return;
    }
    await run(row.categoryId, async () => {
      await api.patchCategory(row.categoryId, { name });
      setRenamingId(null);
      setNotice(`Renamed to ${name}`);
    });
  }

  async function archiveCategory(row: BudgetRow) {
    const ok = window.confirm(
      `Archive "${row.name}"? Its budgets are removed and it disappears from category lists. Existing transactions keep their history.`,
    );
    if (!ok) return;
    await run(row.categoryId, async () => {
      await api.deleteCategory(row.categoryId);
      setNotice(`Archived ${row.name}`);
    });
  }

  if (error && !data) return <p className="error">{error}</p>;
  if (!data) return <p className="loading-line">Loading budgets…</p>;

  const budgeted = data.rows.filter((row) => row.hasBudget);
  const over = budgeted.filter((row) => Number(row.spent) > Number(row.limit));
  const under = budgeted.filter((row) => Number(row.spent) <= Number(row.limit));
  const pace = data.isCurrentMonth ? under.filter((row) => Number(row.projectedMonthEnd) > Number(row.limit)) : [];
  const net = Number(data.totals.remaining);
  const monthProgress = data.daysInMonth ? Math.round((data.dayOfMonth / data.daysInMonth) * 100) : 0;
  const showCopy = data.previousBudgetCount > data.budgetCount;
  const openRow = (row: BudgetRow) =>
    setSelected({ categoryId: row.categoryId, name: row.name, spent: row.spent, limit: row.limit, hasBudget: row.hasBudget });
  const rowById = new Map(data.rows.map((row) => [row.categoryId, row]));
  const donutItems = budgeted.map((row) => ({
    categoryId: row.categoryId,
    categoryName: row.name,
    spent: row.spent,
    limitAmount: row.limit,
    remaining: row.remaining,
    percentUsed: row.percentUsed,
    status: row.status,
    projectedMonthEnd: row.projectedMonthEnd,
  }));

  return (
    <div className="stack">
      <div className="page-toolbar">
        <div>
          <h1 className="page-title">Budgets</h1>
          <p className="period">Set a monthly limit for each category and track how you're pacing.</p>
        </div>
        <label className="month-pick">
          Month
          <select value={month} onChange={(event) => setMonth(event.target.value)}>
            {monthOptions.map((key) => (
              <option key={key} value={key}>
                {monthLabel(key)}
                {key === thisMonth ? ' (current)' : key > thisMonth ? ' (next)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="error">{error}</p>}
      {notice && (
        <div className="flash-toast" role="status">
          {notice}
        </div>
      )}

      {showCopy && (
        <div className="card bud-banner">
          <div>
            <strong>
              {data.budgetCount === 0
                ? `No budgets set for ${monthLabel(month)} yet`
                : `${data.previousBudgetCount - data.budgetCount} budget(s) from ${monthLabel(data.previousMonth)} aren't set here`}
            </strong>
            <p className="muted">Budgets are saved per month. Copy last month's limits, then adjust whatever changed.</p>
          </div>
          <button type="button" className="primary" disabled={busyId !== null} onClick={() => void copyFromPrevious()}>
            Copy from {monthLabel(data.previousMonth).split(' ')[0]}
          </button>
        </div>
      )}

      {data.budgetCount === 0 && !showCopy && (
        <div className="card bud-banner">
          <div>
            <strong>No budgets set for {monthLabel(month)} yet</strong>
            <p className="muted">
              Type a limit next to any category below. Once you do, the AI assistant can tell you where you went over
              budget and where you saved.
            </p>
          </div>
        </div>
      )}

      <section className="stat-strip" aria-label="Budget summary">
        <article className="card">
          <div className="label">Budgeted</div>
          <div className="metric">{usd(data.totals.budgeted)}</div>
          <p className="muted">
            {data.budgetCount} categor{data.budgetCount === 1 ? 'y' : 'ies'} with a limit
          </p>
        </article>
        <article className="card">
          <div className="label">Spent</div>
          <div className="metric">{usd(data.totals.spentOnBudgeted)}</div>
          <p className="muted">{usd(data.totals.spentTotal)} across all categories</p>
        </article>
        <article className="card">
          <div className="label">{net >= 0 ? 'Left to spend' : 'Over budget by'}</div>
          <div className={`metric ${net >= 0 ? 'bud-good' : 'bud-bad'}`}>{usd(Math.abs(net))}</div>
          <p className="muted">net across budgeted categories</p>
        </article>
        <article className="card">
          <div className="label">{data.isCurrentMonth ? 'Month progress' : data.isPastMonth ? 'Month' : 'Planning'}</div>
          <div className="metric">{data.isCurrentMonth ? `Day ${data.dayOfMonth}` : data.isPastMonth ? 'Complete' : 'Upcoming'}</div>
          {data.isCurrentMonth ? (
            <div className="progress" aria-label={`${monthProgress}% of the month elapsed`}>
              <span style={{ width: `${monthProgress}%` }} />
            </div>
          ) : (
            <p className="muted">{data.isPastMonth ? 'Final results' : 'Set limits ahead of time'}</p>
          )}
        </article>
      </section>

      {budgeted.length > 0 && (
        <>
          <article className="card budget-health-card budget-health-fill">
            <div className="row space">
              <h2>Budget health</h2>
              <span className="muted bh-hint">Click a category to see its transactions</span>
            </div>
            <BudgetHealthGrid
              items={donutItems}
              onSelect={(item) => {
                const row = rowById.get(item.categoryId);
                if (row) openRow(row);
              }}
            />
          </article>

          <section className="grid cards-2">
            <article className="card">
              <div className="row space">
                <h2>Over budget</h2>
                {Number(data.review.excess) > 0 && <span className="bud-bad">{usd(data.review.excess)} excess</span>}
              </div>
              {over.length === 0 && pace.length === 0 ? (
                <p className="muted">Nothing over budget{data.isCurrentMonth ? ' so far' : ''}.</p>
              ) : (
                <ul className="bud-list">
                  {over.map((row) => (
                    <li key={row.categoryId} className="bud-list-click" onClick={() => openRow(row)}>
                      <span className="swatch" style={{ background: colorForCategory(row.name) }} />
                      <button type="button" className="bud-list-name" onClick={(e) => { e.stopPropagation(); openRow(row); }}>
                        {row.name}
                      </button>
                      <strong className="bud-bad">+{usd(Number(row.spent) - Number(row.limit))}</strong>
                    </li>
                  ))}
                  {pace.map((row) => (
                    <li key={row.categoryId} className="bud-list-click" onClick={() => openRow(row)}>
                      <span className="swatch" style={{ background: colorForCategory(row.name) }} />
                      <button type="button" className="bud-list-name" onClick={(e) => { e.stopPropagation(); openRow(row); }}>
                        {row.name}
                      </button>
                      <span className="bud-warn">on pace for {usd(row.projectedMonthEnd)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
            <article className="card">
              <div className="row space">
                <h2>{data.isPastMonth ? 'Saved' : 'Under budget'}</h2>
                {Number(data.review.surplus) > 0 && <span className="bud-good">{usd(data.review.surplus)} surplus</span>}
              </div>
              {under.length === 0 ? (
                <p className="muted">No categories are under budget.</p>
              ) : (
                <ul className="bud-list">
                  {[...under]
                    .sort((a, b) => Number(b.remaining) - Number(a.remaining))
                    .slice(0, 6)
                    .map((row) => (
                      <li key={row.categoryId} className="bud-list-click" onClick={() => openRow(row)}>
                        <span className="swatch" style={{ background: colorForCategory(row.name) }} />
                        <button type="button" className="bud-list-name" onClick={(e) => { e.stopPropagation(); openRow(row); }}>
                          {row.name}
                        </button>
                        <strong className="bud-good">{usd(row.remaining)} left</strong>
                      </li>
                    ))}
                </ul>
              )}
            </article>
          </section>
        </>
      )}

      <article className="card stack">
        <div className="row space">
          <h2>Categories</h2>
          <button type="button" className="secondary" onClick={() => setAdding((value) => !value)}>
            {adding ? 'Cancel' : '+ Add category'}
          </button>
        </div>

        {adding && (
          <form className="bud-add" onSubmit={addCategory}>
            <label>
              Category name
              <input name="name" placeholder="e.g. Pets" maxLength={80} required autoFocus />
            </label>
            <label>
              Monthly budget (optional)
              <input name="limit" type="number" min="0" step="any" inputMode="decimal" placeholder="150" />
            </label>
            <button className="primary" disabled={busyId === 'new'}>
              Add
            </button>
          </form>
        )}

        {Number(data.uncategorizedSpent) > 0 && (
          <p className="bud-note">
            {usd(data.uncategorizedSpent)} spent this month isn't in a category yet.{' '}
            <Link to="/transactions" className="see-all">
              Categorize it
            </Link>
          </p>
        )}

        <div className="bud-table" role="table" aria-label="Budgets by category">
          <div className="bud-head" role="row">
            <span role="columnheader">Category</span>
            <span role="columnheader">Progress</span>
            <span role="columnheader">Budget</span>
            <span role="columnheader">{data.isPastMonth ? 'Result' : 'Left'}</span>
            <span role="columnheader">Last month</span>
            <span role="columnheader" aria-label="Actions" />
          </div>
          {data.rows.map((row) => {
            const spent = Number(row.spent);
            const limit = Number(row.limit);
            const left = limit - spent;
            const pct = Math.min(Math.max(row.percentUsed, 0), 100);
            const paceOver =
              data.isCurrentMonth && row.hasBudget && row.status !== 'over' && Number(row.projectedMonthEnd) > limit;
            return (
              <div className={`bud-row status-${row.status}`} role="row" key={row.categoryId}>
                <div className="bud-name" role="cell">
                  <span className="swatch" style={{ background: colorForCategory(row.name) }} />
                  {renamingId === row.categoryId ? (
                    <form className="bud-rename" onSubmit={(event) => void renameCategory(row, event)}>
                      <input name="name" defaultValue={row.name} maxLength={80} autoFocus aria-label="Category name" />
                      <button className="primary">Save</button>
                      <button type="button" className="secondary" onClick={() => setRenamingId(null)}>
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <div>
                      <button type="button" className="bud-name-btn" onClick={() => openRow(row)} title="Show transactions">
                        {row.name}
                      </button>
                      {row.isCustom && <span className="bud-tag">Custom</span>}
                    </div>
                  )}
                </div>
                <div className="bud-progress" role="cell">
                  <div className="bud-bar" aria-hidden="true">
                    <span style={{ width: `${row.hasBudget ? pct : 0}%` }} />
                  </div>
                  <small>
                    {row.hasBudget
                      ? `${usd(spent)} of ${usd(limit)}`
                      : spent > 0
                        ? `${usd(spent)} spent · no budget`
                        : 'No spending'}
                    {paceOver && <em> · on pace for {usd(row.projectedMonthEnd)}</em>}
                    {row.expectedFromSubscriptions && (
                      <Link className="bud-sub-link" to="/subscriptions">
                        {usd(row.expectedFromSubscriptions)}/mo in confirmed subscriptions
                      </Link>
                    )}
                  </small>
                </div>
                <div role="cell">
                  <BudgetInput row={row} disabled={busyId === row.categoryId} onCommit={commitBudget} />
                </div>
                <div className="bud-left" role="cell">
                  {row.hasBudget ? (
                    <span className={`badge ${row.status}`}>{left < 0 ? `Over ${usd(-left)}` : `${usd(left)} left`}</span>
                  ) : (
                    <span className="muted">No budget</span>
                  )}
                </div>
                <div className="bud-last" role="cell">
                  {Number(row.lastMonthSpent) > 0 ? usd(row.lastMonthSpent) : '—'}
                </div>
                <div className="bud-actions" role="cell">
                  {row.isCustom && renamingId !== row.categoryId && (
                    <>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Rename"
                        aria-label={`Rename ${row.name}`}
                        onClick={() => setRenamingId(row.categoryId)}
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Archive"
                        aria-label={`Archive ${row.name}`}
                        onClick={() => void archiveCategory(row)}
                      >
                        ×
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p className="field-hint">
          Edit a limit and press Enter or click away to save. Clear it to remove the budget. Changes apply to{' '}
          {monthLabel(month)} only.
        </p>
      </article>
      {selected && <CategoryTransactionsPanel category={selected} month={month} onClose={closePanel} />}
    </div>
  );
}
