import { colorForCategory } from '@finance-os/shared';
import { useState } from 'react';
import { usd } from '../format';

const RADIUS = 26;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const PREVIEW = 8;

export type BudgetHealthItem = {
  categoryId: string;
  categoryName: string;
  spent: string;
  limitAmount: string;
  remaining: string;
  percentUsed: number;
  status: string;
  projectedMonthEnd?: string;
};

const STATUS_RANK: Record<string, number> = { over: 0, near_limit: 1, watch: 2, healthy: 3 };
const STATUS_LABEL: Record<string, string> = { over: 'Over', near_limit: 'Near limit', watch: 'Watch', healthy: 'On track' };

function Tile({ item, onSelect }: { item: BudgetHealthItem; onSelect?: (item: BudgetHealthItem) => void }) {
  const spent = Number(item.spent);
  const limit = Number(item.limitAmount);
  const used = limit > 0 ? item.percentUsed : spent > 0 ? 100 : 0;
  const dash = (Math.min(Math.max(used, 0), 100) / 100) * CIRCUMFERENCE;
  const over = used >= 100 && spent > 0;
  const left = limit - spent;
  const pace =
    !over && item.projectedMonthEnd && limit > 0 && Number(item.projectedMonthEnd) > limit ? item.projectedMonthEnd : null;

  const body = (
    <>
      <span className="bh-ring" aria-hidden="true">
        <svg viewBox="0 0 64 64">
          <circle className="bh-track" cx="32" cy="32" r={RADIUS} />
          <circle
            className="bh-fill"
            cx="32"
            cy="32"
            r={RADIUS}
            stroke={over ? 'var(--over)' : colorForCategory(item.categoryName)}
            strokeDasharray={`${dash} ${CIRCUMFERENCE}`}
            transform="rotate(-90 32 32)"
          />
        </svg>
        <span className="bh-pct">{Math.round(used)}%</span>
      </span>
      <span className="bh-text">
        <span className="bh-name">{item.categoryName}</span>
        <span className="bh-amounts">
          {usd(item.spent)} <span className="muted">of {usd(item.limitAmount)}</span>
        </span>
        <span className={`bh-foot status-${item.status}`}>
          <span className="bh-dot" />
          {over ? `${usd(-left)} over` : pace ? `On pace for ${usd(pace)}` : `${usd(left)} left`}
          <span className="sr-only"> · {STATUS_LABEL[item.status] ?? item.status}</span>
        </span>
      </span>
    </>
  );

  return onSelect ? (
    <button
      type="button"
      className={`bh-tile status-${item.status}`}
      onClick={() => onSelect(item)}
      aria-label={`${item.categoryName}: ${usd(item.spent)} of ${usd(item.limitAmount)}. Show transactions`}
    >
      {body}
    </button>
  ) : (
    <div className={`bh-tile status-${item.status}`}>{body}</div>
  );
}

/**
 * Compact budget health: one tile per budgeted category, most at-risk first.
 * Tiles open the category's transactions when `onSelect` is given.
 */
export function BudgetHealthGrid({
  items,
  onSelect,
}: {
  items: BudgetHealthItem[];
  onSelect?: (item: BudgetHealthItem) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const sorted = [...items].sort(
    (a, b) => (STATUS_RANK[a.status] ?? 4) - (STATUS_RANK[b.status] ?? 4) || b.percentUsed - a.percentUsed,
  );
  const visible = showAll ? sorted : sorted.slice(0, PREVIEW);

  return (
    <div className="bh">
      <div className="bh-grid">
        {visible.map((item) => (
          <Tile key={item.categoryId} item={item} onSelect={onSelect} />
        ))}
      </div>
      {sorted.length > PREVIEW && (
        <button type="button" className="sub-toggle" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer' : `Show all ${sorted.length} budgets`}
        </button>
      )}
    </div>
  );
}
