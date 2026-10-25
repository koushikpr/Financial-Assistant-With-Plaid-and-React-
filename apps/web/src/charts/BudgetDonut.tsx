import { colorForCategory } from '@finance-os/shared';
import { usd } from '../format';

const RADIUS = 54;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export type BudgetDonutItem = {
  categoryId: string;
  categoryName: string;
  spent: string;
  limitAmount: string;
  remaining: string;
  percentUsed: number;
  status: string;
  projectedMonthEnd?: string;
};

export function BudgetDonut({
  categoryName,
  spent,
  limitAmount,
  remaining,
  percentUsed,
  status,
  projectedMonthEnd,
}: BudgetDonutItem) {
  const spentN = Number(spent);
  const limitN = Number(limitAmount);
  const used = limitN > 0 ? percentUsed : spentN > 0 ? 100 : 0;
  const capped = Math.min(Math.max(used, 0), 100);
  const dash = (capped / 100) * CIRCUMFERENCE;
  const color = colorForCategory(categoryName);
  const over = used >= 100 && spentN > 0;

  return (
    <article className="budget-donut">
      <div className="budget-donut-ring" aria-hidden="true">
        <svg viewBox="0 0 140 140">
          <circle className="budget-donut-track" cx="70" cy="70" r={RADIUS} />
          <circle
            className="budget-donut-fill"
            cx="70"
            cy="70"
            r={RADIUS}
            stroke={over ? 'var(--over)' : color}
            strokeDasharray={`${dash} ${CIRCUMFERENCE}`}
            transform="rotate(-90 70 70)"
          />
        </svg>
        <div className="budget-donut-center">
          <strong>{Math.round(used)}%</strong>
          <span>used</span>
        </div>
      </div>
      <h3>{categoryName}</h3>
      <p>
        {limitN > 0 ? (
          <>
            {usd(spent)} / {usd(limitAmount)}
          </>
        ) : (
          <>{usd(spent)} spent</>
        )}
      </p>
      <p className="muted">{limitN > 0 ? `Left ${usd(remaining)}` : 'No limit'}</p>
      <span className={`badge ${status}`}>{status.replace('_', ' ')}</span>
    </article>
  );
}
