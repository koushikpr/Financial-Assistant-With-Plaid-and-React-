import { formatShare, monthLabel, monthsBack, type SpendingPlanner } from '@finance-os/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { BarChart } from '../charts/BarChart';
import { BudgetHealthGrid } from '../charts/BudgetHealthGrid';
import { Donut } from '../charts/Donut';
import { SeeMore } from '../charts/SeeMore';
import { shortDate, usd } from '../format';
import { AssistantPanel } from './AssistantPanel';
import { CategoryTransactionsPanel, type PanelCategory } from './CategoryTransactionsPanel';

type Widgets = {
  month: string;
  netWorth: { netWorth: string; assets: string; liabilities: string };
  netWorthAfterTax?: string;
  taxReserve?: { ytdTax: string; setAside: string; accountNames: string[] };
  avgMonthlyExpenses: string;
  budgetHealth: Array<{
    categoryId: string;
    categoryName: string;
    spent: string;
    limitAmount: string;
    remaining: string;
    percentUsed: number;
    status: string;
    projectedMonthEnd: string;
  }>;
  recommendations: Array<{ id: string; title: string; why: string; impact: string }>;
  accounts: Array<{
    id: string;
    name: string;
    type: string;
    institutionName: string | null;
    available: string;
    current: string;
    isLiability: boolean;
    labeledItem: { itemName: string; label: string; buyable: boolean } | null;
  }>;
};

const REC_PREVIEW = 3;
const RANGE_NOUN = { monthly: 'month', quarterly: 'quarter', yearly: 'year' } as const;

type Account = { id: string; name: string };
type Category = { id: string; name: string; isArchived?: boolean };

type Tx = {
  id: string;
  merchant: string;
  amount: string;
  transactionDate: string;
  transactionType: string;
  account?: { name: string } | null;
  category?: { id: string; name: string } | null;
};

type Focus =
  | { kind: 'category'; name: string }
  | { kind: 'income' }
  | { kind: 'spent' }
  | null;

function AccountPicker({
  accounts,
  selectedIds,
  onChange,
}: {
  accounts: Account[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const allSelected = selectedIds.length === 0 || selectedIds.length === accounts.length;
  const label = allSelected
    ? 'All accounts'
    : selectedIds.length === 1
      ? (accounts.find((account) => account.id === selectedIds[0])?.name ?? '1 account')
      : `${selectedIds.length} accounts`;

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  function toggleAll() {
    onChange([]);
  }

  function toggleAccount(id: string) {
    if (allSelected) {
      onChange(accounts.filter((account) => account.id !== id).map((account) => account.id));
      return;
    }
    if (selectedIds.includes(id)) {
      const next = selectedIds.filter((item) => item !== id);
      onChange(next.length === 0 ? [] : next);
      return;
    }
    const next = [...selectedIds, id];
    onChange(next.length === accounts.length ? [] : next);
  }

  return (
    <div className="account-picker" ref={root}>
      <span className="showing">Showing:</span>
      <button
        type="button"
        className="account-picker-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
      </button>
      {open && (
        <div className="account-picker-menu" role="listbox" aria-multiselectable="true">
          <label className="account-option">
            <input type="checkbox" checked={allSelected} onChange={toggleAll} />
            All accounts
          </label>
          {accounts.map((account) => (
            <label key={account.id} className="account-option">
              <input
                type="checkbox"
                checked={allSelected || selectedIds.includes(account.id)}
                onChange={() => toggleAccount(account.id)}
              />
              {account.name}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** Home page: net worth, spending analysis by month / quarter / year, accounts, budgets. India sends live on Transfers to India. */
export function OverviewPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [range, setRange] = useState<'monthly' | 'quarterly' | 'yearly'>('monthly');
  const [includeIncome, setIncludeIncome] = useState(false);
  const [planner, setPlanner] = useState<SpendingPlanner | null>(null);
  const [widgets, setWidgets] = useState<Widgets | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [focus, setFocus] = useState<Focus>(null);
  const [txs, setTxs] = useState<Tx[]>([]);
  const [txLoading, setTxLoading] = useState(false);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [budgetFocus, setBudgetFocus] = useState<PanelCategory | null>(null);
  const [showAllRecs, setShowAllRecs] = useState(false);
  /** Bumped after the assistant applies a change, so figures reload. */
  const [refreshKey, setRefreshKey] = useState(0);

  const accountFilter = useMemo(
    () => (selectedAccountIds.length > 0 && selectedAccountIds.length < accounts.length ? selectedAccountIds : undefined),
    [accounts.length, selectedAccountIds],
  );

  useEffect(() => {
    api
      .listAccounts()
      .then((value) => setAccounts(value as Account[]))
      .catch(() => setAccounts([]));
    api
      .listCategories()
      .then((value) =>
        setCategories((value as Category[]).filter((category) => !category.isArchived)),
      )
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    api
      .getSpending({ month, range, accountIds: accountFilter })
      .then((value) => setPlanner(value as SpendingPlanner))
      .catch((err) => setError(err.message));
  }, [month, range, accountFilter, refreshKey]);

  useEffect(() => {
    api
      .getWidgets(month)
      .then((value) => setWidgets(value as Widgets))
      .catch(() => setWidgets(null));
  }, [month, refreshKey]);

  useEffect(() => {
    if (!focus) {
      setTxs([]);
      return;
    }
    let cancelled = false;
    setTxLoading(true);
    api
      .listTransactions({
        month,
        range,
        category: focus.kind === 'category' ? focus.name : undefined,
        type: focus.kind === 'income' ? 'income' : 'expense',
        accountIds: accountFilter,
      })
      .then((value) => {
        if (!cancelled) setTxs(Array.isArray(value) ? (value as Tx[]) : []);
      })
      .catch(() => {
        if (!cancelled) setTxs([]);
      })
      .finally(() => {
        if (!cancelled) setTxLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [focus, month, range, accountFilter]);

  if (error) return <p className="error">{error}</p>;
  if (!planner) return <p>Loading analytics…</p>;

  const budgetedHealth = (widgets?.budgetHealth ?? []).filter((item) => Number(item.limitAmount) > 0);
  const spentLabel = range === 'monthly' ? 'Spent so far' : 'Gross spending';
  const selectedCategory = focus?.kind === 'category' ? focus.name : null;

  function toggleCategory(name: string | null) {
    if (!name || (focus?.kind === 'category' && focus.name === name)) {
      setFocus(null);
      return;
    }
    setTxs([]);
    setTxLoading(true);
    setFocus({ kind: 'category', name });
  }

  function openSpent() {
    if (focus?.kind === 'spent') {
      setFocus(null);
      return;
    }
    setTxs([]);
    setTxLoading(true);
    setFocus({ kind: 'spent' });
  }

  function openIncome() {
    setIncludeIncome(true);
    if (focus?.kind === 'income') {
      setFocus(null);
      return;
    }
    setTxs([]);
    setTxLoading(true);
    setFocus({ kind: 'income' });
  }

  async function moveCategory(txId: string, categoryId: string) {
    const current = txs.find((row) => row.id === txId);
    if (!categoryId || current?.category?.id === categoryId) return;
    setMovingId(txId);
    try {
      await api.confirmCategory(txId, categoryId);
      const [nextPlanner, nextTxs] = await Promise.all([
        api.getSpending({ month, range, accountIds: accountFilter }),
        api.listTransactions({
          month,
          range,
          category: focus?.kind === 'category' ? focus.name : undefined,
          type: focus?.kind === 'income' ? 'income' : 'expense',
          accountIds: accountFilter,
        }),
      ]);
      setPlanner(nextPlanner as SpendingPlanner);
      setTxs(Array.isArray(nextTxs) ? (nextTxs as Tx[]) : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not move transaction');
    } finally {
      setMovingId(null);
    }
  }

  const drawerTitle =
    focus?.kind === 'category'
      ? focus.name
      : focus?.kind === 'income'
        ? 'Income'
        : focus?.kind === 'spent'
          ? 'All spending'
          : '';

  return (
    <div className="stack planner">
      <div className="planner-head">
        <div>
          <h1 className="page-title">Overview</h1>
          <p className="period">
            {planner.title} · click a card, bar, or category to see its transactions
          </p>
        </div>
        <div className="range-tabs" role="tablist" aria-label="Time range">
          {(['monthly', 'quarterly', 'yearly'] as const).map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={range === item}
              className={range === item ? 'on' : undefined}
              onClick={() => setRange(item)}
            >
              {item.charAt(0).toUpperCase() + item.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="planner-toolbar">
        <AccountPicker accounts={accounts} selectedIds={selectedAccountIds} onChange={setSelectedAccountIds} />
        <label className="month-pick">
          Show
          <select value={month} onChange={(event) => setMonth(event.target.value)}>
            {monthsBack(new Date().toISOString().slice(0, 7), 12).map((key) => (
              <option key={key} value={key}>
                {monthLabel(key)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section className="stat-strip overview-stats" aria-label="Headline statistics">
        <article className="card overview-networth">
          <div className="label">Net worth</div>
          <div className="metric">{widgets ? usd(widgets.netWorth.netWorth) : '—'}</div>
          {widgets && (
            <p className="muted">
              Banks {usd(widgets.netWorth.assets)} · Cards {usd(widgets.netWorth.liabilities)}
              {widgets.netWorthAfterTax ? <><br />After YTD tax {usd(widgets.netWorthAfterTax)}</> : null}
            </p>
          )}
        </article>
        <button
          type="button"
          className={focus?.kind === 'income' ? 'card stat-card on' : 'card stat-card'}
          onClick={openIncome}
        >
          <div className="label">Gross income</div>
          <div className="metric">{usd(planner.income)}</div>
          <p className="muted">Excludes card payments and transfers</p>
        </button>
        <button
          type="button"
          className={focus?.kind === 'spent' ? 'card stat-card on' : 'card stat-card'}
          onClick={openSpent}
        >
          <div className="label">{spentLabel}</div>
          <div className="metric">{usd(planner.spent)}</div>
          <p className="muted">{widgets ? `Avg ${usd(widgets.avgMonthlyExpenses)} a month` : 'Show spending transactions'}</p>
        </button>
        <article className="card">
          <div className="label">Net this {RANGE_NOUN[range]}</div>
          <div className={`metric ${Number(planner.net) >= 0 ? 'bud-good' : 'bud-bad'}`}>{usd(planner.net)}</div>
          <p className="muted">{Number(planner.net) >= 0 ? 'Saved after spending' : 'Spent more than earned'}</p>
        </article>
      </section>

      <AssistantPanel onChanged={() => setRefreshKey((value) => value + 1)} />

      <section className="planner-grid">
        <article className="card planner-card">
          <div className="row space">
            <button type="button" className="hero-btn" onClick={openSpent}>
              <h2>{planner.title}</h2>
              <p className="hero-spent">
                {usd(planner.spent)} <span>{spentLabel}</span>
              </p>
            </button>
            <label className="toggle-switch">
              Income
              <input
                type="checkbox"
                checked={includeIncome}
                onChange={(event) => setIncludeIncome(event.target.checked)}
              />
              <span>{includeIncome ? 'On' : 'Off'}</span>
            </label>
          </div>
          <BarChart
            series={planner.series}
            average={planner.averageSpending}
            includeIncome={includeIncome}
            onSelect={setMonth}
            onSpending={openSpent}
            onIncome={openIncome}
          />
        </article>

        <article className="card planner-card">
          <h2>Spending by category</h2>
          <div className="category-split">
            <div className="category-list">
              {planner.categories.length === 0 && <p className="muted">No expenses this period.</p>}
              {planner.categories.map((row) => {
                const open = selectedCategory === row.name;
                return (
                  <button
                    key={row.name}
                    type="button"
                    className={open ? 'cat-row on' : 'cat-row'}
                    onClick={() => toggleCategory(row.name)}
                    aria-expanded={open}
                  >
                    <span className="cat-main">
                      <span className="swatch" style={{ background: row.color }} />
                      <span className="cat-name">{row.name}</span>
                    </span>
                    <span className="cat-amt">{usd(row.amount)}</span>
                    <span className="cat-pct">{formatShare(row.percent)}</span>
                    <span className="cat-chevron" aria-hidden="true">
                      {open ? '▾' : '›'}
                    </span>
                  </button>
                );
              })}
            </div>
            <Donut
              categories={planner.categories}
              total={planner.spent}
              selected={selectedCategory}
              onSelect={toggleCategory}
            />
          </div>
          <Link to="/transactions" className="see-all">
            See all transactions
          </Link>
        </article>
      </section>

      {focus && (
        <article className="card tx-drawer" aria-live="polite">
          <div className="tx-drawer-head">
            <div>
              <h2>{drawerTitle}</h2>
              <p className="muted">
                {txLoading ? 'Loading transactions…' : `${txs.length} transaction${txs.length === 1 ? '' : 's'}`}
              </p>
            </div>
            <button type="button" className="secondary" onClick={() => setFocus(null)}>
              Close
            </button>
          </div>
          {!txLoading && txs.length === 0 && <p className="muted">No transactions in this view.</p>}
          {txs.length > 0 && (
            <table className="tx-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Merchant</th>
                  <th>Account</th>
                  <th>Category</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {txs.map((row) => (
                  <tr key={row.id}>
                    <td>{shortDate(row.transactionDate)}</td>
                    <td>
                      <strong>{row.merchant}</strong>
                    </td>
                    <td>{row.account?.name ?? '—'}</td>
                    <td>
                      <select
                        className="tx-cat-select"
                        aria-label={`Move ${row.merchant} to another category`}
                        value={row.category?.id ?? ''}
                        disabled={movingId === row.id}
                        onChange={(event) => moveCategory(row.id, event.target.value)}
                      >
                        {!row.category && <option value="">Uncategorized</option>}
                        {categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>{usd(row.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </article>
      )}

      {widgets && widgets.accounts.length > 0 && (
        <section className="card accounts-card accounts-full">
          <div className="row space">
            <h2>Accounts</h2>
            <Link to="/settings#banks" className="see-all">
              Manage banks
            </Link>
          </div>
          <div className="accounts-rail" aria-label="Accounts">
            {widgets.accounts.map((account) => (
              <article className="account-tile account-tab" key={account.id}>
                <p className="muted">
                  {account.institutionName ?? 'Manual'} · {account.type}
                </p>
                <strong>{account.name}</strong>
                <div className="metric">{usd(account.isLiability ? account.current : account.available)}</div>
                {account.labeledItem && (
                  <p className={account.labeledItem.buyable ? 'healthy' : 'watch'}>
                    {account.labeledItem.itemName} {account.labeledItem.label}
                  </p>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {widgets && (
        <section className="overview-lower">
          <article className="card">
            <div className="row space">
              <h2>Budget health · {monthLabel(month)}</h2>
              <Link to="/budgets" className="see-all">
                Budgets
              </Link>
            </div>
            {budgetedHealth.length === 0 ? (
              <p className="muted">
                No budgets for this month. <Link to="/budgets">Set some limits</Link>.
              </p>
            ) : (
              <BudgetHealthGrid
                items={budgetedHealth}
                onSelect={(item) =>
                  setBudgetFocus({
                    categoryId: item.categoryId,
                    name: item.categoryName,
                    spent: item.spent,
                    limit: item.limitAmount,
                    hasBudget: Number(item.limitAmount) > 0,
                  })
                }
              />
            )}
          </article>
          <article className="card recs-card">
            <h2>Smart recommendations</h2>
            <div className="rec-list">
              {widgets.recommendations.length === 0 && <p className="muted">Nothing needs attention.</p>}
              {(showAllRecs ? widgets.recommendations : widgets.recommendations.slice(0, REC_PREVIEW)).map((item) => (
                <div key={item.id} className="rec-card">
                  <strong>{item.title}</strong>
                  <p>{item.why}</p>
                  <p className="muted">{item.impact}</p>
                </div>
              ))}
            </div>
            {widgets.recommendations.length > REC_PREVIEW && (
              <SeeMore expanded={showAllRecs} onClick={() => setShowAllRecs((value) => !value)} />
            )}
          </article>
        </section>
      )}

      {budgetFocus && (
        <CategoryTransactionsPanel category={budgetFocus} month={month} onClose={() => setBudgetFocus(null)} />
      )}
    </div>
  );
}
