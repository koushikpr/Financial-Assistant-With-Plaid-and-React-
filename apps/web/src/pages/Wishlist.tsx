import { FormEvent, useEffect, useState } from 'react';
import { api } from '../api';

export function WishlistPage() {
  const [items, setItems] = useState<Array<{ id: string; name: string; price: string; category: string }>>([]);
  const [analysis, setAnalysis] = useState<Record<string, { affordable: boolean; impact: string; explanation: string }>>(
    {},
  );

  async function reload() {
    const rows = (await api.listWishlist()) as Array<{ id: string; name: string; price: string; category: string }>;
    setItems(rows);
    const next: typeof analysis = {};
    for (const item of rows) {
      next[item.id] = (await api.getAffordability(item.id)) as never;
    }
    setAnalysis(next);
  }

  useEffect(() => {
    void reload();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await api.createWishlistItem({
      name: data.get('name'),
      price: data.get('price'),
      category: data.get('category'),
      priority: data.get('priority'),
    });
    await reload();
  }

  return (
    <div className="stack">
      <h1 className="page-title">Wishlist</h1>
      <p className="muted">Affordability uses leftover Chase spending, not Chime emergency funds.</p>
      <form className="card stack" onSubmit={onSubmit}>
        <input name="name" placeholder="Item" required />
        <input name="price" placeholder="180.00" required />
        <select name="category" defaultValue="Electronics">
          <option>House</option>
          <option>Personal</option>
          <option>Hobby</option>
          <option>Travel</option>
          <option>Electronics</option>
        </select>
        <select name="priority" defaultValue="medium">
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
        <button className="primary">Add item</button>
      </form>
      {items.map((item) => (
        <article className="card" key={item.id}>
          <h2>
            {item.name} · ${item.price}
          </h2>
          <p className="muted">{item.category}</p>
          {analysis[item.id] && (
            <>
              <p>{analysis[item.id]?.impact}</p>
              <p className="muted">{analysis[item.id]?.explanation}</p>
            </>
          )}
        </article>
      ))}
    </div>
  );
}
