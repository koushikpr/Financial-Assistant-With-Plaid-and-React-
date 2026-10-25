import { FormEvent, useEffect, useState } from 'react';
import { api } from '../api';
import { openPlaidLink } from '../plaidLink';

type Connection = {
  id: string;
  provider: string;
  status: string;
  institutionName: string | null;
  lastSyncedAt: string | null;
  accounts: Array<{ id: string; name: string; type: string; currentBalance: string }>;
};

type Integrations = {
  providers: Array<{
    id: string;
    name: string;
    status: string;
    environment?: string;
    note: string;
    connections: Connection[];
  }>;
};

export function SettingsPage() {
  const [settings, setSettings] = useState<{
    displayName: string;
    rentAmount: string;
    categorizationThreshold: number;
  } | null>(null);
  const [accounts, setAccounts] = useState<
    Array<{ id: string; name: string; type: string; currentBalance: string; connectionStatus?: string }>
  >([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string; isArchived: boolean }>>([]);
  const [integrations, setIntegrations] = useState<Integrations | null>(null);
  const [bankError, setBankError] = useState('');
  const [bankBusy, setBankBusy] = useState('');

  async function reload() {
    const [set, acc, cats, integ] = await Promise.all([
      api.getSettings(),
      api.listAccounts(),
      api.listCategories(),
      api.listIntegrations(),
    ]);
    setSettings(set as never);
    setAccounts(acc as never);
    setCategories(cats as never);
    setIntegrations(integ as Integrations);
  }

  useEffect(() => {
    void reload();
  }, []);

  if (!settings) return <p>Loading…</p>;

  const plaid = integrations?.providers.find((provider) => provider.id === 'plaid');

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await api.patchSettings({
      displayName: data.get('displayName'),
      rentAmount: data.get('rentAmount'),
    });
    await reload();
  }

  async function addAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await api.createAccount({
      name: data.get('name'),
      institutionName: data.get('institutionName') || 'Manual',
      type: data.get('type'),
      currentBalance: data.get('currentBalance'),
    });
    await reload();
  }

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await api.createCategory({ name: data.get('name') });
    await reload();
  }

  async function connectBank() {
    setBankError('');
    setBankBusy('Connecting bank…');
    try {
      if (plaid?.environment === 'sandbox' && 'connectPlaidSandbox' in api) {
        setBankBusy('Importing sandbox bank…');
        await api.connectPlaidSandbox();
        await reload();
        return;
      }
      const { linkToken } = await api.createPlaidLinkToken();
      const result = await openPlaidLink(linkToken);
      if (!result) {
        setBankBusy('');
        return;
      }
      setBankBusy('Importing accounts…');
      await api.exchangePlaidToken(result);
      await reload();
    } catch (error) {
      setBankError(error instanceof Error ? error.message : 'Could not connect bank');
    } finally {
      setBankBusy('');
    }
  }

  async function syncConnection(id: string) {
    setBankError('');
    setBankBusy('Syncing…');
    try {
      await api.syncPlaidConnection(id);
      await reload();
    } catch (error) {
      setBankError(error instanceof Error ? error.message : 'Sync failed');
    } finally {
      setBankBusy('');
    }
  }

  async function disconnectConnection(id: string) {
    setBankError('');
    setBankBusy('Disconnecting…');
    try {
      await api.disconnectPlaid(id);
      await reload();
    } catch (error) {
      setBankError(error instanceof Error ? error.message : 'Disconnect failed');
    } finally {
      setBankBusy('');
    }
  }

  return (
    <div className="stack">
      <h1 className="page-title">Settings</h1>
      <article className="card stack" id="banks">
        <h2>Banks</h2>
        <p className="muted">
          Connect a bank through Plaid. This app never asks for your bank password and only reads
          balances and transactions. A new connection imports about 12 months of history.
        </p>
        {plaid && (
          <p className="muted">
            {plaid.environment === 'production' ? 'Live bank connections' : 'Test data only'} · {plaid.note}
          </p>
        )}
        {bankError && <p className="error">{bankError}</p>}
        <div className="row">
          <button
            type="button"
            className="primary"
            disabled={plaid?.status !== 'ready' || Boolean(bankBusy)}
            onClick={() => void connectBank()}
          >
            {bankBusy || (plaid?.environment === 'production' ? 'Connect your bank' : 'Connect bank')}
          </button>
        </div>
        {plaid?.connections.map((connection) => (
          <div key={connection.id} className="bank-connection">
            <div>
              <strong>{connection.institutionName ?? 'Linked bank'}</strong>
              <p className="muted">
                {connection.status}
                {connection.lastSyncedAt ? ` · synced ${new Date(connection.lastSyncedAt).toLocaleString()}` : ''}
              </p>
              {connection.accounts.map((account) => (
                <p key={account.id} className="muted">
                  {account.name} · {account.type} · ${account.currentBalance}
                </p>
              ))}
            </div>
            {connection.status === 'connected' && (
              <div className="row">
                <button
                  type="button"
                  className="secondary"
                  disabled={Boolean(bankBusy)}
                  onClick={() => void syncConnection(connection.id)}
                >
                  Sync now
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={Boolean(bankBusy)}
                  onClick={() => void disconnectConnection(connection.id)}
                >
                  Disconnect
                </button>
              </div>
            )}
          </div>
        ))}
      </article>
      <form className="card stack" onSubmit={saveSettings}>
        <h2>Household</h2>
        <label>
          Display name
          <input name="displayName" defaultValue={settings.displayName} />
        </label>
        <label>
          Rent / fixed housing (may be 0)
          <input name="rentAmount" defaultValue={settings.rentAmount} />
        </label>
        <button className="primary">Save settings</button>
      </form>
      <form className="card stack" onSubmit={addAccount}>
        <h2>Manual accounts</h2>
        <input name="name" placeholder="Checking" required />
        <input name="institutionName" placeholder="Institution" />
        <select name="type" defaultValue="checking">
          <option value="checking">Checking</option>
          <option value="savings">Savings</option>
          <option value="credit">Credit</option>
          <option value="other">Other</option>
        </select>
        <input name="currentBalance" placeholder="0.00" required />
        <button className="secondary">Add account</button>
        {accounts
          .filter((account) => account.connectionStatus !== 'connected')
          .map((account) => (
            <p key={account.id}>
              {account.name} · {account.type} · ${account.currentBalance}
            </p>
          ))}
      </form>
      <form className="card stack" onSubmit={addCategory}>
        <h2>Categories</h2>
        <input name="name" placeholder="New category" required />
        <button className="secondary">Add category</button>
        {categories
          .filter((category) => !category.isArchived)
          .map((category) => (
            <div className="row" key={category.id}>
              <span>{category.name}</span>
              <button type="button" className="secondary" onClick={() => void api.deleteCategory(category.id).then(reload)}>
                Archive
              </button>
            </div>
          ))}
      </form>
    </div>
  );
}
