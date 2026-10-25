import { partitionBudgets } from '@finance-os/shared';
import { useState } from 'react';
import { usd } from '../format';
import { BudgetDonut, type BudgetDonutItem } from './BudgetDonut';
import { SeeMore } from './SeeMore';

export function BudgetHealthDonuts({
  items,
  variant = 'compact',
}: {
  items: BudgetDonutItem[];
  variant?: 'compact' | 'row';
}) {
  const [open, setOpen] = useState(false);
  const [extraId, setExtraId] = useState('');
  const { featured, more } = partitionBudgets(items);
  const extra = more.find((item) => item.categoryId === extraId);
  const visible = extra ? [...featured, extra] : featured;

  if (featured.length === 0 && more.length === 0) {
    return <p className="muted">Add Groceries, Rent, Bills & Utilities, or Amazon / Shopping budgets.</p>;
  }

  return (
    <div className={`budget-health ${variant === 'row' ? 'budget-health-row' : ''}`}>
      <div className={`budget-donuts ${variant === 'row' ? 'budget-donuts-row' : ''}`}>
        {visible.map((item) => (
          <BudgetDonut key={item.categoryId} {...item} />
        ))}
      </div>
      {more.length > 0 && (
        <div className="budget-more-box">
          {open && (
            <div className="budget-more-menu" role="listbox">
              <button
                type="button"
                className={!extraId ? 'on' : undefined}
                onClick={() => {
                  setExtraId('');
                  setOpen(false);
                }}
              >
                Featured only
              </button>
              {more.map((item) => (
                <button
                  key={item.categoryId}
                  type="button"
                  role="option"
                  aria-selected={extraId === item.categoryId}
                  className={extraId === item.categoryId ? 'on' : undefined}
                  onClick={() => {
                    setExtraId(item.categoryId);
                    setOpen(false);
                  }}
                >
                  <span>{item.categoryName}</span>
                  <span>{usd(item.spent)}</span>
                </button>
              ))}
            </div>
          )}
          <SeeMore expanded={open} onClick={() => setOpen((value) => !value)} />
        </div>
      )}
    </div>
  );
}
