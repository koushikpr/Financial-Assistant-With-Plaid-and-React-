import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { BudgetHealthDonuts } from '../charts/BudgetHealthDonuts';
import { SeeMore } from '../charts/SeeMore';

const REC_PREVIEW = 2;

type Widgets = {
  month: string;
  availableMoney: string;
  leftoverSpend: string;
  netWorth: { assets: string; liabilities: string; netWorth: string };
  emergencyFund: { name: string; allocated: string; target: string; percent: number } | null;
  indiaNetWorth: { usdAmount: string; inrAmount: string; count: number };
  avgMonthlyExpenses: string;
  netWorthAfterTax?: string;
  taxReserve?: {
    ytdTax: string;
    setAside: string;
    remaining: string;
    surplus: string;
    percent: number;
    funded: boolean;
    accountNames: string[];
  };
  spendingDelta: { current: string; change: string };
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
  recommendations: Array<{ id: string; title: string; why: string; impact: string; action: string }>;
  wishlistCards: Array<{ id: string; name: string; price: string; affordable: boolean; impact: string }>;
  accounts: Array<{
    id: string;
    name: string;
    type: string;
    institutionName: string | null;
    available: string;
    current: string;
    isLiability: boolean;
    labeledItem: { itemName: string; label: string; buyable: boolean } | null;
    coverages: Array<{ itemName: string; label: string }>;
  }>;
};

export function DashboardPage() {
  const [data, setData] = useState<Widgets | null>(null);
  const [error, setError] = useState('');
  const [showAllRecs, setShowAllRecs] = useState(false);

  useEffect(() => {
    api
      .getWidgets()
      .then((value) => setData(value as Widgets))
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p>Loading widgets…</p>;

  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Widgets</h1>
        <p className="period">Period {data.month} · Home-screen style board</p>
      </div>
      <section className="stat-strip" aria-label="Headline statistics">
        <article className="card">
          <div className="label">US net worth</div>
          <div className="metric">${data.netWorth.netWorth}</div>
          <p className="muted">
            US banks ${data.netWorth.assets} · Cards ${data.netWorth.liabilities}
          </p>
        </article>
        <article className="card">
          <div className="label">Net worth after tax</div>
          <div className="metric">${data.netWorthAfterTax ?? data.netWorth.netWorth}</div>
          <p className="muted">
            {data.taxReserve
              ? `YTD tax $${data.taxReserve.ytdTax} reserved in Wells Fargo`
              : 'After estimated YTD tax'}
          </p>
        </article>
        <article className="card">
          <div className="label">Indian Net Worth</div>
          <div className="metric">${data.indiaNetWorth.usdAmount}</div>
          <p className="muted">
            {data.indiaNetWorth.count} lifetime transfer{data.indiaNetWorth.count === 1 ? '' : 's'}
            {Number(data.indiaNetWorth.inrAmount) > 0 ? ` · ₹${data.indiaNetWorth.inrAmount}` : ''}
          </p>
        </article>
        <article className="card">
          <div className="label">YTD tax</div>
          <div className="metric">{data.taxReserve ? `$${data.taxReserve.ytdTax}` : '—'}</div>
          <p className="muted">
            {data.taxReserve
              ? `Set aside $${data.taxReserve.setAside}${data.taxReserve.accountNames[0] ? ` · ${data.taxReserve.accountNames[0]}` : ''}`
              : 'Link Wells Fargo for tax set-aside'}
          </p>
        </article>
        <article className="card">
          <div className="label">Avg Monthly Expenses</div>
          <div className="metric">${data.avgMonthlyExpenses}</div>
          <p className="muted">This month ${data.spendingDelta.current}</p>
        </article>
      </section>

      <section className="card accounts-card accounts-full">
        <h2>Accounts</h2>
        <p className="muted">
          Chase is regular expenses. Wells Fargo is YTD tax set-aside. Chime is emergency funds.
          <Link to="/settings#banks"> Connect a bank</Link> with Plaid if needed.
        </p>
        <div className="accounts-rail" role="tablist" aria-label="Accounts">
          {data.accounts.map((account) => (
            <article className="account-tile account-tab" key={account.id}>
              <p className="muted">
                {account.institutionName ?? 'Manual'} · {account.type}
              </p>
              <strong>{account.name}</strong>
              <div className="metric">${account.isLiability ? account.current : account.available}</div>
              {account.labeledItem && (
                <p className={account.labeledItem.buyable ? 'healthy' : 'watch'}>
                  {account.labeledItem.itemName} {account.labeledItem.label}
                </p>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="card budget-full">
        <h2>Budget health</h2>
        <BudgetHealthDonuts items={data.budgetHealth} variant="row" />
      </section>

      <section className="widget-row">
        <article className="card recs-card">
          <h2>Smart recommendations</h2>
          <div className="rec-list">
            {data.recommendations.length === 0 && <p className="muted">Nothing needs attention.</p>}
            {(showAllRecs ? data.recommendations : data.recommendations.slice(0, REC_PREVIEW)).map((item) => (
              <div key={item.id} className="rec-card">
                <strong>{item.title}</strong>
                <p>{item.why}</p>
                <p className="muted">{item.impact}</p>
              </div>
            ))}
          </div>
          {data.recommendations.length > REC_PREVIEW && (
            <SeeMore expanded={showAllRecs} onClick={() => setShowAllRecs((value) => !value)} />
          )}
        </article>
        <article className="card">
          <h2>Wishlist</h2>
          {data.wishlistCards.map((item, index) => (
            <div className="row" key={item.id}>
              <div>
                <strong>
                  {index + 1}. {item.name}
                </strong>
                <p className="muted">{item.impact}</p>
              </div>
              <div>
                <strong>${item.price}</strong>
                <p className={item.affordable ? 'healthy' : 'watch'}>
                  {item.affordable ? 'Buyable' : 'Wait'}
                </p>
              </div>
            </div>
          ))}
        </article>
      </section>
    </div>
  );
}
