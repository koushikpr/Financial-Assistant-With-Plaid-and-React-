import { useEffect, useState } from 'react';
import { api } from '../api';

export function SubscriptionsPage() {
  const [rows, setRows] = useState<
    Array<{
      id: string;
      name: string;
      merchant: string;
      amount: string;
      frequency: string;
      status: string;
      category?: { name: string } | null;
    }>
  >([]);

  async function reload() {
    setRows((await api.listSubscriptions()) as never);
  }

  useEffect(() => {
    void reload();
  }, []);

  return (
    <div className="stack">
      <h1 className="page-title">Subscriptions</h1>
      <p className="muted">
        Recurring merchants are detected automatically. Confirming a subscription files it under Bills & Utilities.
      </p>
      {rows.map((row) => (
        <article className="card row" key={row.id}>
          <div>
            <strong>{row.name}</strong>
            <p className="muted">
              {row.merchant} · ${row.amount} · {row.frequency} · {row.status}
              {row.category?.name ? ` · ${row.category.name}` : ''}
            </p>
          </div>
          {row.status === 'detected' && (
            <button className="primary" onClick={() => void api.confirmSubscription(row.id).then(reload)}>
              Confirm
            </button>
          )}
        </article>
      ))}
    </div>
  );
}
