import { FormEvent, useEffect, useState } from 'react';
import { api } from '../api';

export function SavingsPage() {
  const [goals, setGoals] = useState<
    Array<{ id: string; name: string; currentAmount: string; targetAmount: string; priority: string }>
  >([]);
  const [preview, setPreview] = useState<{
    surplus: string;
    proposals: Array<{
      amount: string;
      destinationName: string;
      destinationType: string;
      destinationReferenceId: string | null;
      reason: string;
      impact: string;
    }>;
  } | null>(null);

  async function reload() {
    const [goalRows, allocation] = await Promise.all([api.listGoals(), api.previewAllocations()]);
    setGoals(goalRows as never);
    setPreview(allocation as never);
  }

  useEffect(() => {
    void reload();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await api.createGoal({
      name: data.get('name'),
      targetAmount: data.get('targetAmount'),
      currentAmount: data.get('currentAmount') || '0',
      priority: data.get('priority'),
      monthlyTarget: data.get('monthlyTarget') || null,
    });
    await reload();
  }

  return (
    <div className="stack">
      <h1 className="page-title">Savings</h1>
      <p className="muted">
        Chime is the emergency fund. Goal progress uses that balance.
      </p>
      <form className="card stack" onSubmit={onSubmit}>
        <h2>New goal</h2>
        <input name="name" placeholder="Emergency fund" required />
        <input name="targetAmount" placeholder="10000.00" required />
        <input name="currentAmount" placeholder="0.00" />
        <input name="monthlyTarget" placeholder="400.00" />
        <select name="priority" defaultValue="medium">
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
        <button className="primary">Create goal</button>
      </form>
      <div className="grid cards-2">
        {goals.map((goal) => (
          <article className="card" key={goal.id}>
            <h2>{goal.name}</h2>
            <p>
              ${goal.currentAmount} of ${goal.targetAmount}
            </p>
            <span className="badge healthy">{goal.priority}</span>
          </article>
        ))}
      </div>
      {preview && (
        <section className="card">
          <h2>Smart allocation preview</h2>
          <p>Surplus ${preview.surplus}. Accepting records a ledger entry only — no bank transfer.</p>
          {preview.proposals.map((proposal, index) => (
            <div key={index}>
              <strong>
                {proposal.amount} → {proposal.destinationName}
              </strong>
              <p>{proposal.reason}</p>
              <p className="muted">{proposal.impact}</p>
              {proposal.amount !== '0.00' && (
                <button
                  className="secondary"
                  onClick={() =>
                    void api
                      .acceptAllocation({
                        amount: proposal.amount,
                        sourceType: 'surplus',
                        destinationType: proposal.destinationType,
                        destinationReferenceId: proposal.destinationReferenceId,
                        reason: proposal.reason,
                      })
                      .then(reload)
                  }
                >
                  Accept this plan
                </button>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
