import { useEffect, useMemo, useState } from 'react';
import { summarizeSubscriptions, type SubscriptionQuestion } from '@finance-os/shared';
import { api } from '../api';
import { shortDate, usd } from '../format';

type Frequency = 'weekly' | 'monthly' | 'yearly' | 'unknown';
type Status = 'detected' | 'confirmed' | 'ignored' | 'cancelled';

type Sub = {
  id: string;
  name: string;
  merchant: string;
  amount: string;
  frequency: Frequency;
  status: Status;
  nextExpectedDate: string | null;
  category?: { name: string } | null;
  account?: { name: string } | null;
  lastChargeDate: string | null;
  chargeCount: number;
  monthlyAmount: string;
  nextChargeDate: string | null;
  ended: boolean;
  question: SubscriptionQuestion | null;
};

const EVERY: Record<Frequency, string> = {
  weekly: 'every week',
  monthly: 'every month',
  yearly: 'every year',
  unknown: 'on an irregular schedule',
};
/** Questions shown before "Show more"; problems sort ahead of new detections. */
const QUESTION_PREVIEW = 6;
const PER: Record<Frequency, string> = { weekly: '/wk', monthly: '/mo', yearly: '/yr', unknown: '' };

function Question({ row, busy, act }: { row: Sub; busy: boolean; act: (body: Record<string, unknown> | 'confirm') => void }) {
  const q = row.question;
  if (!q) return null;
  const history =
    row.lastChargeDate && row.chargeCount > 0
      ? `Charged ${row.chargeCount} time${row.chargeCount === 1 ? '' : 's'}, last on ${shortDate(row.lastChargeDate)}`
      : null;

  let tone = 'ask';
  let title: string;
  let detail: string | null = history;
  let actions: Array<{ label: string; primary?: boolean; run: Record<string, unknown> | 'confirm' }>;

  switch (q.kind) {
    case 'confirm':
      title = `Is ${row.name} a recurring subscription?`;
      detail = `${usd(row.amount)} ${EVERY[row.frequency]}${history ? ` · ${history}` : ''}`;
      actions = [
        { label: 'Yes, it’s a subscription', primary: true, run: 'confirm' },
        { label: 'Not a subscription', run: { status: 'ignored' } },
      ];
      break;
    case 'missed':
      tone = 'warn';
      title = `${row.name} didn’t charge you on ${shortDate(q.expectedOn)}. Is it discontinued?`;
      actions = [
        { label: 'Still active', primary: true, run: { reviewed: true } },
        { label: 'Yes, I cancelled it', run: { status: 'cancelled' } },
      ];
      break;
    case 'price_changed':
      tone = 'warn';
      title = `${row.name} charged ${usd(q.newAmount)} instead of ${usd(row.amount)} on ${shortDate(q.chargedOn)}. Did the price change?`;
      actions = [
        { label: `Update to ${usd(q.newAmount)}`, primary: true, run: { amount: q.newAmount, reviewed: true } },
        { label: `Keep ${usd(row.amount)}`, run: { reviewed: true } },
      ];
      break;
    case 'charged_after_cancel':
      tone = 'alert';
      title = `${row.name} charged you again on ${shortDate(q.chargedOn)} after you marked it cancelled.`;
      detail = 'If you did not resubscribe, contact the merchant or your bank.';
      actions = [
        { label: 'It’s active again', primary: true, run: { status: 'confirmed', reviewed: true } },
        { label: 'Keep as cancelled', run: { reviewed: true } },
      ];
      break;
  }

  return (
    <article className={`sub-question sub-question-${tone}`}>
      <div className="sub-question-text">
        <strong>{title}</strong>
        {detail && <span className="muted">{detail}</span>}
      </div>
      <div className="sub-question-actions">
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            className={action.primary ? 'primary' : 'secondary'}
            disabled={busy}
            onClick={() => act(action.run)}
          >
            {action.label}
          </button>
        ))}
      </div>
    </article>
  );
}

export function SubscriptionsPage() {
  const [rows, setRows] = useState<Sub[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [showAllQuestions, setShowAllQuestions] = useState(false);

  async function reload() {
    setRows((await api.listSubscriptions()) as Sub[]);
  }

  useEffect(() => {
    reload().catch((err) => setError(err instanceof Error ? err.message : 'Could not load subscriptions'));
  }, []);

  async function act(row: Sub, body: Record<string, unknown> | 'confirm') {
    setBusyId(row.id);
    setError('');
    try {
      if (body === 'confirm') await api.confirmSubscription(row.id);
      else await api.patchSubscription(row.id, body);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update subscription');
    } finally {
      setBusyId(null);
    }
  }

  const totals = useMemo(() => summarizeSubscriptions(rows ?? []), [rows]);
  const questions = useMemo(() => {
    const order = { charged_after_cancel: 0, price_changed: 1, missed: 2, confirm: 3 } as const;
    return (rows ?? [])
      .filter((row) => row.question)
      .sort((a, b) => order[a.question!.kind] - order[b.question!.kind]);
  }, [rows]);
  const active = useMemo(
    () =>
      (rows ?? [])
        .filter((row) => row.status === 'confirmed')
        .sort((a, b) => Number(b.monthlyAmount) - Number(a.monthlyAmount)),
    [rows],
  );
  const inactive = useMemo(
    () => (rows ?? []).filter((row) => row.status === 'cancelled' || row.status === 'ignored' || row.ended),
    [rows],
  );

  if (!rows) {
    return (
      <div className="stack">
        <h1 className="page-title">Subscriptions</h1>
        {error ? <p className="error">{error}</p> : <p className="muted">Loading subscriptions…</p>}
      </div>
    );
  }

  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Subscriptions</h1>
        <p className="period">
          Recurring charges are detected from your transactions. Confirm the real ones and they count toward your monthly total.
        </p>
      </div>
      {error && <p className="error">{error}</p>}

      <section className="stat-strip" aria-label="Subscription totals">
        <article className="card sub-total-card">
          <div className="label">Monthly subscriptions</div>
          <div className="metric">{usd(totals.monthly)}</div>
          <p className="muted">
            {usd(totals.yearly)} a year · {totals.activeCount} active
          </p>
        </article>
        <article className="card">
          <div className="label">Waiting for confirmation</div>
          <div className="metric">{totals.pendingCount}</div>
          <p className="muted">
            {totals.pendingCount > 0 ? `+${usd(totals.pendingMonthly)}/mo if all are real` : 'Nothing new detected'}
          </p>
        </article>
        <article className="card">
          <div className="label">Needs your answer</div>
          <div className={`metric${questions.length > 0 ? ' bud-bad' : ''}`}>{questions.length}</div>
          <p className="muted">{questions.length > 0 ? 'Missed charges, price changes, new ones' : 'All caught up'}</p>
        </article>
      </section>

      {questions.length > 0 && (
        <section className="card stack" aria-label="Questions about your subscriptions">
          <h2 className="sub-heading">Needs your answer</h2>
          <div className="sub-questions">
            {(showAllQuestions ? questions : questions.slice(0, QUESTION_PREVIEW)).map((row) => (
              <Question key={row.id} row={row} busy={busyId === row.id} act={(body) => void act(row, body)} />
            ))}
          </div>
          {questions.length > QUESTION_PREVIEW && (
            <button type="button" className="sub-toggle" aria-expanded={showAllQuestions} onClick={() => setShowAllQuestions((v) => !v)}>
              {showAllQuestions ? 'Show fewer' : `Show ${questions.length - QUESTION_PREVIEW} more`}
            </button>
          )}
        </section>
      )}

      <section className="card stack" aria-label="Active subscriptions">
        <div className="row space">
          <h2 className="sub-heading">Active subscriptions</h2>
          <span className="muted">{usd(totals.monthly)}/mo total</span>
        </div>
        {active.length === 0 ? (
          <p className="empty-state">No confirmed subscriptions yet. Confirm detected ones above to start tracking.</p>
        ) : (
          <table className="sub-table">
            <thead>
              <tr>
                <th>Subscription</th>
                <th>Price</th>
                <th>Per month</th>
                <th>Last charged</th>
                <th>Next expected</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {active.map((row) => (
                <tr key={row.id}>
                  <td className="tx-merchant">
                    <strong>{row.name}</strong>
                    {row.account?.name && <span className="tx-account">{row.account.name}</span>}
                  </td>
                  <td>
                    {usd(row.amount)}
                    <span className="muted">{PER[row.frequency]}</span>
                  </td>
                  <td>{usd(row.monthlyAmount)}</td>
                  <td>{row.lastChargeDate ? shortDate(row.lastChargeDate) : '—'}</td>
                  <td>
                    {row.question?.kind === 'missed' ? (
                      <span className="status-pill status-needs_review">Overdue</span>
                    ) : row.nextChargeDate ? (
                      shortDate(row.nextChargeDate)
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="sub-row-actions">
                    <button
                      type="button"
                      className="sub-link"
                      disabled={busyId === row.id}
                      onClick={() => void act(row, { status: 'cancelled' })}
                    >
                      Mark cancelled
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {inactive.length > 0 && (
        <section className="card stack" aria-label="Cancelled and ignored">
          <button type="button" className="sub-toggle" aria-expanded={showInactive} onClick={() => setShowInactive((v) => !v)}>
            Cancelled, ended &amp; not subscriptions ({inactive.length})
          </button>
          {showInactive && (
            <ul className="sub-inactive">
              {inactive.map((row) => (
                <li key={row.id}>
                  <span>
                    <strong>{row.name}</strong>
                    <span className="muted">
                      {' '}
                      · {usd(row.amount)} {EVERY[row.frequency]} · {row.status === 'cancelled'
                        ? 'Cancelled'
                        : row.status === 'ignored'
                          ? 'Not a subscription'
                          : row.lastChargeDate
                            ? `Ended · last charged ${shortDate(row.lastChargeDate)}`
                            : 'Ended · no matching charges'}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="sub-link"
                    disabled={busyId === row.id}
                    onClick={() => void act(row, { status: 'confirmed', reviewed: true })}
                  >
                    Restore as active
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
