import { add, divide, money, moneyString, multiply } from '../money.js';
import type { BudgetMonthReview, BudgetSnapshot, BudgetStatus } from '../types.js';

export const FEATURED_BUDGET_NAMES = [
  'Groceries',
  'Rent',
  'Bills & Utilities',
  'Amazon / Shopping',
] as const;

export function partitionBudgets<T extends { categoryName: string }>(items: T[]) {
  const featured: T[] = [];
  for (const name of FEATURED_BUDGET_NAMES) {
    const match = items.find((item) => item.categoryName === name);
    if (match) featured.push(match);
  }
  const featuredSet = new Set<string>(FEATURED_BUDGET_NAMES);
  return {
    featured,
    more: items.filter((item) => !featuredSet.has(item.categoryName)),
  };
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function monthKey(date: Date): string {
  const month = `${date.getUTCMonth() + 1}`.padStart(2, '0');
  return `${date.getUTCFullYear()}-${month}`;
}

export function projectedMonthEndSpend(input: {
  spent: string;
  asOf: Date;
  month: string;
}): string {
  const [year, month] = input.month.split('-').map(Number);
  if (!year || !month) return moneyString(input.spent);
  const totalDays = daysInMonth(year, month - 1);
  const elapsed = Math.min(
    totalDays,
    Math.max(1, input.asOf.getUTCDate()),
  );
  return moneyString(multiply(divide(input.spent, elapsed), totalDays));
}

export function budgetStatus(input: {
  percentUsed: number;
  projectedOver: boolean;
  alertThreshold?: number;
}): BudgetStatus {
  const near = (input.alertThreshold ?? 0.8) * 100;
  if (input.percentUsed >= 100) return 'over';
  if (input.percentUsed >= near || input.projectedOver) return 'near_limit';
  if (input.percentUsed >= near - 10) return 'watch';
  return 'healthy';
}

export function buildBudgetSnapshot(input: {
  categoryId: string;
  categoryName: string;
  month: string;
  limitAmount: string;
  spent: string;
  asOf?: Date;
  alertThreshold?: number;
}): BudgetSnapshot {
  const limit = money(input.limitAmount);
  const spent = money(input.spent);
  const remaining = moneyString(limit.minus(spent));
  const percentUsed = limit.isZero() ? 0 : Number(spent.dividedBy(limit).times(100).toFixed(1));
  const projected = projectedMonthEndSpend({
    spent: input.spent,
    asOf: input.asOf ?? new Date(),
    month: input.month,
  });
  const projectedOver = money(projected).greaterThan(limit);
  return {
    categoryId: input.categoryId,
    categoryName: input.categoryName,
    month: input.month,
    limitAmount: moneyString(limit),
    spent: moneyString(spent),
    remaining,
    percentUsed,
    projectedMonthEnd: projected,
    status: budgetStatus({
      percentUsed,
      projectedOver,
      alertThreshold: input.alertThreshold,
    }),
  };
}

export function shouldAlert(snapshot: BudgetSnapshot, alertThreshold = 0.8): boolean {
  return (
    snapshot.percentUsed >= alertThreshold * 100 ||
    snapshot.status === 'over' ||
    money(snapshot.projectedMonthEnd).greaterThan(money(snapshot.limitAmount))
  );
}

export function sumSpent(amounts: string[]): string {
  return moneyString(add(...amounts));
}

export function reviewBudgetMonth(
  snapshots: Array<{ limitAmount: string; remaining: string }>,
): BudgetMonthReview {
  let surplus = money(0);
  let excess = money(0);
  let setCount = 0;
  for (const snapshot of snapshots) {
    if (!money(snapshot.limitAmount).greaterThan(0)) continue;
    setCount += 1;
    const remaining = money(snapshot.remaining);
    if (remaining.greaterThan(0)) surplus = surplus.plus(remaining);
    else if (remaining.lessThan(0)) excess = excess.plus(remaining.abs());
  }
  const net = surplus.minus(excess);
  return {
    surplus: moneyString(surplus),
    excess: moneyString(excess),
    net: moneyString(net),
    status: net.greaterThan(0) ? 'surplus' : net.lessThan(0) ? 'excess' : 'even',
    setCount,
  };
}
