import { FormEvent, useEffect, useState } from 'react';
import { api } from '../api';
import { shortDate, usd } from '../format';

type TransferRow = {
  id: string;
  source?: string;
  amount: string;
  destinationAmount?: string | null;
  provider?: string | null;
  transferDate: string;
  account?: { name: string } | null;
};

type InternalMove = {
  outId: string;
  inId: string;
  amount: string;
  fromBank: string;
  toBank: string;
  outDate: string;
  inDate: string;
};

export function TransfersPage() {
  const [data, setData] = useState<{
    transfers: TransferRow[];
    internal?: InternalMove[];
    monthly: { usdAmount: string; inrAmount: string; count: number };
    yearly: { usdAmount: string; inrAmount: string; count: number };
    lifetime?: { usdAmount: string; inrAmount: string; count: number };
  } | null>(null);
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string }>>([]);

  async function reload() {
    const [transfers, acc] = await Promise.all([api.listTransfers(), api.listAccounts()]);
    setData(transfers as never);
    setAccounts(acc as never);
  }

  useEffect(() => {
    void reload();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await api.createTransfer({
      accountId: form.get('accountId'),
      transferType: 'india',
      amount: form.get('amount'),
      destinationCurrency: 'INR',
      exchangeRate: form.get('exchangeRate') || undefined,
      destinationAmount: form.get('destinationAmount') || undefined,
      fee: form.get('fee') || undefined,
      provider: form.get('provider'),
      transferDate: form.get('transferDate'),
    });
    await reload();
  }

  if (!data) return <p>Loading…</p>;

  const lifetime = data.lifetime ?? data.yearly;
  const internal = data.internal ?? [];

  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Transfers to India</h1>
        <p className="period">
          Money sent to India is kept out of spending and your US net worth. Bank-tagged sends (Cybrid-XPAT and others)
          show up here automatically.
        </p>
      </div>
      <div className="grid cards-3">
        <article className="card">
          <div className="label">This month</div>
          <div className="metric">{usd(data.monthly.usdAmount)}</div>
          <p className="muted">
            {data.monthly.count} transfers
            {Number(data.monthly.inrAmount) > 0 ? ` · ₹${data.monthly.inrAmount}` : ''}
          </p>
        </article>
        <article className="card">
          <div className="label">This year</div>
          <div className="metric">{usd(data.yearly.usdAmount)}</div>
          <p className="muted">
            {data.yearly.count} transfers
            {Number(data.yearly.inrAmount) > 0 ? ` · ₹${data.yearly.inrAmount}` : ''}
          </p>
        </article>
        <article className="card">
          <div className="label">Indian net worth</div>
          <div className="metric">{usd(lifetime.usdAmount)}</div>
          <p className="muted">
            {lifetime.count} lifetime
            {Number(lifetime.inrAmount) > 0 ? ` · ₹${lifetime.inrAmount}` : ''}
          </p>
        </article>
      </div>

      {data.transfers.length > 0 && (
        <article className="card">
          <h2>Sends</h2>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Source</th>
                <th>Amount</th>
                <th>Account</th>
              </tr>
            </thead>
            <tbody>
              {data.transfers.map((row) => (
                <tr key={row.id}>
                  <td>{shortDate(row.transferDate)}</td>
                  <td>
                    <strong>{row.provider || 'India transfer'}</strong>
                    {row.source === 'transaction' && <span className="tx-account">Bank</span>}
                  </td>
                  <td>{usd(row.amount)}</td>
                  <td>{row.account?.name ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      )}

      {internal.length > 0 && (
        <article className="card">
          <h2>Between your banks</h2>
          <p className="muted">
            Same-dollar amounts leaving Chase, Chime, or Wells Fargo and arriving at another of those banks
            within five days. Those moves are treated as transfers, not income or spending.
          </p>
          <table>
            <thead>
              <tr>
                <th>Left</th>
                <th>From</th>
                <th>To</th>
                <th>Arrived</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {internal.map((row) => (
                <tr key={`${row.outId}-${row.inId}`}>
                  <td>{shortDate(row.outDate)}</td>
                  <td>
                    <strong>{row.fromBank}</strong>
                  </td>
                  <td>
                    <strong>{row.toBank}</strong>
                  </td>
                  <td>{shortDate(row.inDate)}</td>
                  <td>{usd(row.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      )}

      <form className="card stack" onSubmit={onSubmit}>
        <h2>Record a send</h2>
        <select name="accountId" required>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
        <input name="amount" placeholder="USD amount" required />
        <input name="exchangeRate" placeholder="Exchange rate (optional)" />
        <input name="destinationAmount" placeholder="INR amount (optional)" />
        <input name="fee" placeholder="Fee" />
        <input name="provider" placeholder="Wise / Remitly / Cybrid" />
        <input name="transferDate" type="date" required />
        <button className="primary">Record transfer</button>
      </form>
    </div>
  );
}
