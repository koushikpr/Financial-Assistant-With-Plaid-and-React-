import type { SpendingBar } from '@finance-os/shared';
import { compactUsd, usd } from '../format';

const Y_MIN = 0;

function niceMax(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 100;
  const exp = Math.floor(Math.log10(value));
  const pow = 10 ** exp;
  const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const needed = value / pow;
  const nice = steps.find((step) => step >= needed * 1.06) ?? 10;
  return nice * pow;
}

export function BarChart({
  series,
  average,
  includeIncome,
  onSelect,
  onSpending,
  onIncome,
}: {
  series: SpendingBar[];
  average: string;
  includeIncome: boolean;
  onSelect: (key: string) => void;
  onSpending?: () => void;
  onIncome?: () => void;
}) {
  const rawMax = Math.max(
    ...series.flatMap((item) => [Number(item.spent), includeIncome ? Number(item.income) : 0]),
    Number(average),
    1,
  );
  const yMax = niceMax(rawMax);
  const ticks = [1, 0.75, 0.5, 0.25, 0].map((part) => part * yMax);
  const avgTop = 100 - ((Number(average) - Y_MIN) / (yMax - Y_MIN)) * 100;
  const selected = series.find((item) => item.selected);
  const columns = { gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))` };

  return (
    <div className={includeIncome ? 'bars with-income' : 'bars'}>
      <div className="bars-frame">
        <div className="bars-y" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} style={{ bottom: `${((tick - Y_MIN) / (yMax - Y_MIN)) * 100}%` }}>
              {compactUsd(tick)}
            </span>
          ))}
        </div>
        <div className="bars-values" style={columns} aria-hidden="true">
          {series.map((item) => (
            <span key={item.key} className={item.selected ? 'bar-value on' : 'bar-value'}>
              {compactUsd(item.spent)}
            </span>
          ))}
        </div>
        <div className="bars-plot" style={columns}>
          {ticks.map((tick) => (
            <div
              key={`grid-${tick}`}
              className="bars-grid"
              style={{ bottom: `${((tick - Y_MIN) / (yMax - Y_MIN)) * 100}%` }}
            />
          ))}
          <div className="avg-line" style={{ top: `${avgTop}%` }} aria-hidden="true" />
          {series.map((item) => {
            const spentPct = ((Number(item.spent) - Y_MIN) / (yMax - Y_MIN)) * 100;
            const incomePct = ((Number(item.income) - Y_MIN) / (yMax - Y_MIN)) * 100;
            const label = includeIncome
              ? `${item.label}: spent ${usd(item.spent)}, income ${usd(item.income)}`
              : `${item.label}: ${usd(item.spent)} spent`;
            return (
              <button
                key={item.key}
                type="button"
                className={item.selected ? 'bar-col selected' : 'bar-col'}
                onClick={() => onSelect(item.key)}
                aria-pressed={item.selected}
                aria-label={label}
                title={label}
              >
                <span className="bar-track">
                  {includeIncome && (
                    <span className="bar income" style={{ height: `${Math.max(incomePct, 2)}%` }} />
                  )}
                  <span className="bar spent" style={{ height: `${Math.max(spentPct, 2)}%` }} />
                </span>
              </button>
            );
          })}
        </div>
        <div className="bars-labels" style={columns}>
          {series.map((item) => (
            <button
              key={item.key}
              type="button"
              className={item.selected ? 'bar-label on' : 'bar-label'}
              onClick={() => onSelect(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="bar-legend">
        <button type="button" className="legend-item spend" onClick={onSpending}>
          Spending <strong>{usd(selected?.spent ?? '0')}</strong>
        </button>
        {includeIncome && (
          <button type="button" className="legend-item income" onClick={onIncome}>
            Income <strong>{usd(selected?.income ?? '0')}</strong>
          </button>
        )}
        <span className="legend-item average">
          Average spending <strong>{usd(average)}</strong>
        </span>
      </div>
    </div>
  );
}
