import { add, divide, money, moneyString } from '../money.js';
import { monthKey } from './budget.js';
import { previousMonthKey } from './networth.js';

export const CATEGORY_COLORS: Record<string, string> = {
  Groceries: '#60a5fa',
  Dining: '#34d399',
  'Food & drink': '#34d399',
  'Amazon / Shopping': '#f472b6',
  Shopping: '#f472b6',
  Travel: '#fb7185',
  Transportation: '#38bdf8',
  Gas: '#22d3ee',
  'Bills & Utilities': '#a78bfa',
  Rent: '#c084fc',
  Home: '#c084fc',
  Subscriptions: '#fb923c',
  Entertainment: '#f472b6',
  Healthcare: '#2dd4bf',
  'Money sent to India': '#f59e0b',
  Other: '#94a3b8',
  Uncategorized: '#64748b',
};

const FALLBACK = ['#2dd4bf', '#fbbf24', '#60a5fa', '#fb923c', '#c084fc', '#34d399'];

export function colorForCategory(name: string): string {
  if (CATEGORY_COLORS[name]) return CATEGORY_COLORS[name];
  const hash = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return FALLBACK[hash % FALLBACK.length] ?? '#6b7874';
}

export interface CategoryShare {
  name: string;
  amount: string;
  percent: number;
  color: string;
}

export interface SpendingBar {
  key: string;
  label: string;
  spent: string;
  income: string;
  selected: boolean;
}

export interface SpendingPlanner {
  month: string;
  range: 'monthly' | 'quarterly' | 'yearly';
  title: string;
  spent: string;
  income: string;
  net: string;
  averageSpending: string;
  series: SpendingBar[];
  categories: CategoryShare[];
}

export function monthLabel(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  return new Date(Date.UTC(year ?? 1970, (mon ?? 1) - 1, 1)).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function shortMonthLabel(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  return new Date(Date.UTC(year ?? 1970, (mon ?? 1) - 1, 1)).toLocaleDateString('en-US', {
    month: 'short',
    timeZone: 'UTC',
  });
}

export function monthsBack(from: string, count: number): string[] {
  const keys = [from];
  let cursor = from;
  for (let i = 1; i < count; i += 1) {
    cursor = previousMonthKey(cursor);
    keys.unshift(cursor);
  }
  return keys;
}

export function quarterKeys(month: string): string[] {
  const [year, mon] = month.split('-').map(Number);
  const start = Math.floor(((mon ?? 1) - 1) / 3) * 3 + 1;
  return [0, 1, 2].map((offset) => `${year}-${String(start + offset).padStart(2, '0')}`);
}

export function yearMonthKeys(month: string): string[] {
  const year = month.slice(0, 4);
  return Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`);
}

export function plannerKeys(month: string, range: SpendingPlanner['range']): string[] {
  if (range === 'yearly') return yearMonthKeys(month);
  if (range === 'quarterly') return quarterKeys(month);
  return monthsBack(month, 6);
}

export function plannerTitle(month: string, range: SpendingPlanner['range']): string {
  if (range === 'yearly') return `${month.slice(0, 4)} spending`;
  if (range === 'quarterly') {
    const quarter = Math.ceil(Number(month.slice(5, 7) || 1) / 3);
    return `Q${quarter} spending`;
  }
  return `${monthLabel(month).split(' ')[0]} spending`;
}

export function formatShare(percent: number): string {
  if (percent > 0 && percent < 1) return `${percent.toFixed(1)}%`;
  return `${Math.round(percent)}%`;
}

export function categoryShares(
  rows: Array<{ name: string; amount: string }>,
): CategoryShare[] {
  const total = add(...rows.map((row) => row.amount));
  if (total.isZero()) {
    return rows.map((row) => ({
      name: row.name,
      amount: moneyString(row.amount),
      percent: 0,
      color: colorForCategory(row.name),
    }));
  }
  return [...rows]
    .sort((a, b) => money(b.amount).comparedTo(money(a.amount)))
    .map((row) => ({
      name: row.name,
      amount: moneyString(row.amount),
      percent: Number(divide(row.amount, total).times(100).toFixed(1)),
      color: colorForCategory(row.name),
    }));
}

export function averageOf(values: string[]): string {
  if (values.length === 0) return '0.00';
  return moneyString(divide(add(...values), values.length));
}

export function buildSpendingPlanner(input: {
  month: string;
  range: 'monthly' | 'quarterly' | 'yearly';
  buckets: Record<string, { spent: string; income: string }>;
  categories: Array<{ name: string; amount: string }>;
}): SpendingPlanner {
  const keys = plannerKeys(input.month, input.range);
  const asOf = monthKey(new Date());
  const focusKeys = (input.range === 'monthly' ? [input.month] : keys).filter(
    (key) => key <= asOf || key === input.month,
  );
  const series: SpendingBar[] = keys.map((key) => ({
    key,
    label: shortMonthLabel(key),
    spent: moneyString(input.buckets[key]?.spent ?? '0'),
    income: moneyString(input.buckets[key]?.income ?? '0'),
    selected: key === input.month,
  }));
  const spent = add(...focusKeys.map((key) => input.buckets[key]?.spent ?? '0'));
  const income = add(...focusKeys.map((key) => input.buckets[key]?.income ?? '0'));
  return {
    month: input.month,
    range: input.range,
    title: plannerTitle(input.month, input.range),
    spent: moneyString(spent),
    income: moneyString(income),
    net: moneyString(income.minus(spent)),
    averageSpending: averageOf(
      series.filter((item) => item.key <= asOf || item.key === input.month).map((item) => item.spent),
    ),
    series,
    categories: categoryShares(input.categories),
  };
}

export function donutOffsets(categories: CategoryShare[]): Array<CategoryShare & { dash: number; offset: number; circumference: number }> {
  const circumference = 2 * Math.PI * 68;
  let cursor = 0;
  return categories.map((item) => {
    const dash = (item.percent / 100) * circumference;
    const slice = { ...item, dash, offset: -cursor, circumference };
    cursor += dash;
    return slice;
  });
}

export function donutSlices(
  categories: CategoryShare[],
): Array<CategoryShare & { start: number; end: number }> {
  let cursor = 0;
  return categories.map((item) => {
    const start = cursor;
    cursor += item.percent / 100;
    return { ...item, start, end: Math.min(cursor, 1) };
  });
}

export { monthKey };
