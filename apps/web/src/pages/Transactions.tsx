import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { shortDate, usd } from '../format';

type Tx = {
  id: string;
  merchant: string;
  amount: string;
  transactionDate: string;
  transactionType: string;
  categorizationStatus: string;
  category?: { id: string; name: string } | null;
  account?: { name: string } | null;
};
type Account = { id: string; name: string };
type Category = { id: string; name: string };
type Panel = 'add' | 'csv' | null;

const STATUS_LABEL: Record<string, string> = {
  unreviewed: 'Unreviewed',
  auto: 'Auto-matched',
  needs_review: 'Needs review',
  needs_clarification: 'Needs input',
  confirmed: 'Confirmed',
};

function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
      <path d="m20 20-3.2-3.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 16V7m0 0 4 4M12 7 8 11M5 19h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TransactionsPage() {
  const yearMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const year = yearMonth.slice(0, 4);
  const [rows, setRows] = useState<Tx[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function reload() {
    const [tx, acc, cats] = await Promise.all([
      api.listTransactions({ month: yearMonth, range: 'yearly' }),
      api.listAccounts(),
      api.listCategories(),
    ]);
    setRows(tx as Tx[]);
    setAccounts(acc as Account[]);
    setCategories(cats as Category[]);
  }

  useEffect(() => {
    reload().catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await api.createTransaction({
      accountId: data.get('accountId'),
      merchant: data.get('merchant'),
      amount: data.get('amount'),
      transactionDate: String(data.get('date')),
      transactionType: data.get('type'),
    });
    event.currentTarget.reset();
    setPanel(null);
    setNotice('Transaction added');
    await reload();
  }

  async function onImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = (event.currentTarget.elements.namedItem('file') as HTMLInputElement).files?.[0];
    if (!file) return;
    const result = (await api.importTransactions(file, file.name)) as { imported?: number };
    event.currentTarget.reset();
    setPanel(null);
    setNotice(`Imported ${result.imported ?? 0} transactions`);
    await reload();
  }

  async function setCategory(row: Tx, categoryId: string) {
    if (!categoryId || row.category?.id === categoryId) return;
    setSavingId(row.id);
    try {
      await api.confirmCategory(row.id, categoryId);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update category');
    } finally {
      setSavingId(null);
    }
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (needle && !row.merchant.toLowerCase().includes(needle)) return false;
      if (categoryFilter === 'uncategorized' && row.category) return false;
      if (categoryFilter !== 'all' && categoryFilter !== 'uncategorized' && row.category?.id !== categoryFilter)
        return false;
      if (statusFilter !== 'all' && row.categorizationStatus !== statusFilter) return false;
      return true;
    });
  }, [rows, query, categoryFilter, statusFilter]);

  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Transactions</h1>
        <p className="period">{year} year to date · Search, review, and sort merchants into categories.</p>
      </div>
      {error && <p className="error">{error}</p>}
      {notice && (
        <div className="flash-toast" role="status">
          {notice}
        </div>
      )}

      <div className="card stack">
        <div className="tx-toolbar">
          <div className="tx-search">
            <SearchIcon />
            <input
              type="search"
              placeholder="Search by merchant…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search transactions by merchant"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label="Filter by category"
          >
            <option value="all">All categories</option>
            <option value="uncategorized">Uncategorized</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            {Object.entries(STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <span className="tx-count">
            {filtered.length} of {rows.length} transaction{rows.length === 1 ? '' : 's'}
          </span>
          <div className="tx-icon-actions">
            <button
              type="button"
              className="icon-btn"
              aria-label="Quick add"
              title="Quick add"
              onClick={() => setPanel(panel === 'add' ? null : 'add')}
            >
              <PlusIcon />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Import CSV"
              title="Import CSV"
              onClick={() => setPanel(panel === 'csv' ? null : 'csv')}
            >
              <UploadIcon />
            </button>
            {panel && (
              <div className="tx-toast" role="dialog" aria-label={panel === 'add' ? 'Quick add' : 'CSV import'}>
                <div className="tx-toast-head">
                  <strong>{panel === 'add' ? 'Quick add' : 'CSV import'}</strong>
                  <button type="button" className="icon-btn" aria-label="Close" onClick={() => setPanel(null)}>
                    ×
                  </button>
                </div>
                {panel === 'add' ? (
                  <form className="stack" onSubmit={onCreate}>
                    <label>
                      Account
                      <select name="accountId" required>
                        {accounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Merchant
                      <input name="merchant" placeholder="e.g. Trader Joe's" required />
                    </label>
                    <div className="row">
                      <label style={{ flex: 1, minWidth: 110 }}>
                        Amount
                        <input name="amount" placeholder="12.50" required />
                      </label>
                      <label style={{ flex: 1, minWidth: 130 }}>
                        Date
                        <input name="date" type="date" required />
                      </label>
                    </div>
                    <label>
                      Type
                      <select name="type" defaultValue="expense">
                        <option value="expense">Expense</option>
                        <option value="income">Income</option>
                        <option value="refund">Refund</option>
                      </select>
                    </label>
                    <button className="primary">Add</button>
                  </form>
                ) : (
                  <form className="stack" onSubmit={onImport}>
                    <p className="field-hint">Required columns: date, amount, merchant</p>
                    <input ref={fileRef} name="file" type="file" accept=".csv" required />
                    <button className="secondary">Import CSV</button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="empty-state">No transactions match these filters.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Merchant</th>
                <th>Amount</th>
                <th>Category</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id}>
                  <td>{shortDate(row.transactionDate)}</td>
                  <td className="tx-merchant">
                    <strong>{row.merchant}</strong>
                    {row.account?.name && <span className="tx-account">{row.account.name}</span>}
                  </td>
                  <td>{usd(row.amount)}</td>
                  <td>
                    <span className={row.category ? 'category-pill' : 'category-pill uncategorized'}>
                      {row.category?.name ?? 'Uncategorized'}
                      <select
                        aria-label={`Set category for ${row.merchant}`}
                        value={row.category?.id ?? ''}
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
                    <span className={`status-pill status-${row.categorizationStatus}`}>
                      {STATUS_LABEL[row.categorizationStatus] ?? row.categorizationStatus.replace('_', ' ')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
