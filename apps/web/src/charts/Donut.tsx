import { donutSlices, formatShare, type CategoryShare } from '@finance-os/shared';
import { useId } from 'react';
import { usd } from '../format';

function polar(cx: number, cy: number, radius: number, degrees: number) {
  const radians = ((degrees - 90) * Math.PI) / 180;
  return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
}

function slicePath(
  cx: number,
  cy: number,
  startFrac: number,
  endFrac: number,
  inner: number,
  outer: number,
) {
  const sweep = Math.max(endFrac - startFrac, 0.004);
  if (sweep >= 0.999) {
    return [
      `M ${cx + outer} ${cy}`,
      `A ${outer} ${outer} 0 1 1 ${cx - outer} ${cy}`,
      `A ${outer} ${outer} 0 1 1 ${cx + outer} ${cy}`,
      `M ${cx + inner} ${cy}`,
      `A ${inner} ${inner} 0 1 0 ${cx - inner} ${cy}`,
      `A ${inner} ${inner} 0 1 0 ${cx + inner} ${cy}`,
    ].join(' ');
  }
  const start = startFrac * 360;
  const end = startFrac * 360 + sweep * 360;
  const large = sweep > 0.5 ? 1 : 0;
  const outerStart = polar(cx, cy, outer, start);
  const outerEnd = polar(cx, cy, outer, end);
  const innerEnd = polar(cx, cy, inner, end);
  const innerStart = polar(cx, cy, inner, start);
  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outer} ${outer} 0 ${large} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${inner} ${inner} 0 ${large} 0 ${innerStart.x} ${innerStart.y}`,
    'Z',
  ].join(' ');
}

export function Donut({
  categories,
  total,
  selected,
  onSelect,
}: {
  categories: CategoryShare[];
  total: string;
  selected?: string | null;
  onSelect?: (name: string | null) => void;
}) {
  const uid = useId().replace(/:/g, '');
  const slices = donutSlices(categories);
  const gap = slices.length > 1 ? 0.008 : 0;
  const active = categories.find((item) => item.name === selected);
  const centerLabel = selected ?? 'Total';
  const centerValue = usd(active?.amount ?? total);

  return (
    <div className="donut-ui">
      <svg viewBox="0 0 220 220" className="donut" role="img" aria-label={`Total spent ${usd(total)}`}>
        <defs>
          <radialGradient id={`${uid}-hole`} cx="50%" cy="38%" r="70%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.14)" />
            <stop offset="100%" stopColor="rgba(8,18,16,0.72)" />
          </radialGradient>
        </defs>
        <circle cx="110" cy="110" r="100" fill="rgba(255,255,255,0.03)" />
        <circle cx="110" cy="110" r="88" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="28" />
        {slices.map((slice) => {
          const isOn = selected === slice.name;
          const dimmed = Boolean(selected) && !isOn;
          const raw = slice.end - slice.start;
          const start = raw > gap * 2 ? slice.start + gap / 2 : slice.start;
          const end = raw > gap * 2 ? slice.end - gap / 2 : Math.max(slice.end, slice.start + 0.012);
          if (end <= start) return null;
          return (
            <path
              key={slice.name}
              className={isOn ? 'donut-slice on' : dimmed ? 'donut-slice dim' : 'donut-slice'}
              d={slicePath(110, 110, start, end, 66, 92)}
              fill={slice.color}
              fillRule="evenodd"
              role="button"
              tabIndex={0}
              aria-pressed={isOn}
              aria-label={`${slice.name} ${usd(slice.amount)}, ${slice.percent}%`}
              onClick={() => onSelect?.(isOn ? null : slice.name)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect?.(isOn ? null : slice.name);
                }
              }}
            >
              <title>
                {slice.name}: {usd(slice.amount)} ({slice.percent}%)
              </title>
            </path>
          );
        })}
        <circle cx="110" cy="110" r="58" fill={`url(#${uid}-hole)`} stroke="rgba(255,255,255,0.08)" />
      </svg>
      <div className="donut-center">
        <span className="donut-kicker">{centerLabel}</span>
        <strong className="donut-total">{centerValue}</strong>
        {active ? <span className="donut-share">{formatShare(active.percent)} of spend</span> : <span className="donut-share">Tap a slice</span>}
      </div>
    </div>
  );
}
