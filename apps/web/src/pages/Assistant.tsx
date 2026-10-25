import { FormEvent, useState } from 'react';
import { api } from '../api';

export function AssistantPage() {
  const [messages, setMessages] = useState<Array<{ role: string; content: string }>>([]);
  const [review, setReview] = useState<{ narrative: string; month: string } | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = String(new FormData(form).get('message') ?? '');
    form.reset();
    setMessages((current) => [...current, { role: 'user', content: message }]);
    const result = (await api.chat({ message })) as { reply: string };
    setMessages((current) => [...current, { role: 'assistant', content: result.reply }]);
  }

  return (
    <div className="stack">
      <h1 className="page-title">AI Assistant</h1>
      <p className="muted">Answers use application data only. Estimates are labeled.</p>
      <div className="chat">
        {messages.map((message, index) => (
          <div key={index} className={`bubble ${message.role}`}>
            {message.content}
          </div>
        ))}
      </div>
      <form className="row" onSubmit={onSubmit}>
        <input name="message" placeholder="How much did I spend on groceries?" required />
        <button className="primary">Ask</button>
      </form>
      <button
        className="secondary"
        onClick={() => void api.monthlyReview().then((value) => setReview(value as never))}
      >
        Generate monthly review
      </button>
      {review && (
        <article className="card">
          <h2>Monthly review · {review.month}</h2>
          <p>{review.narrative}</p>
        </article>
      )}
    </div>
  );
}
