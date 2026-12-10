import { useState } from 'react';
import { api } from '../api';
import { AssistantPanel } from './AssistantPanel';

export function AssistantPage() {
  const [review, setReview] = useState<{ narrative: string; month: string } | null>(null);
  const [loading, setLoading] = useState(false);

  async function generateReview() {
    setLoading(true);
    try {
      setReview((await api.monthlyReview()) as { narrative: string; month: string });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="stack">
      <div className="row space">
        <div>
          <h1 className="page-title">AI Assistant</h1>
          <p className="period">Ask about your money, or ask it to set up categories and budgets for you.</p>
        </div>
        <button className="secondary" disabled={loading} onClick={() => void generateReview()}>
          {loading ? 'Writing review…' : 'Generate monthly review'}
        </button>
      </div>
      {review && (
        <article className="card">
          <h2>Monthly review · {review.month}</h2>
          <p style={{ whiteSpace: 'pre-wrap' }}>{review.narrative}</p>
        </article>
      )}
      <AssistantPanel tall />
    </div>
  );
}
