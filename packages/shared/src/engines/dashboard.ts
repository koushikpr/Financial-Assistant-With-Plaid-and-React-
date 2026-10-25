import { add, clampNonNegative, money, moneyString, subtract } from '../money.js';
import type { BudgetSnapshot, Recommendation } from '../types.js';
import type { AllocationPreview } from '../types.js';
import type { AffordabilityResult } from '../types.js';

export interface DashboardFacts {
  availableMoney: string;
  monthlyIncome: string;
  monthlySpending: string;
  remainingAfterSpend: string;
  savingsProgress: {
    current: string;
    target: string;
    percent: number;
  };
  leftoverSpend: string;
  budgetHealth: BudgetSnapshot[];
  recommendations: Recommendation[];
}

export function leftoverSpendable(input: {
  availableMoney: string;
  upcomingFixed: string;
  plannedSavings: string;
}): string {
  return moneyString(
    clampNonNegative(subtract(subtract(input.availableMoney, input.upcomingFixed), input.plannedSavings)),
  );
}

export function savingsProgress(current: string, target: string): { current: string; target: string; percent: number } {
  const targetAmount = money(target);
  const percent = targetAmount.isZero()
    ? 0
    : Number(money(current).dividedBy(targetAmount).times(100).toFixed(1));
  return {
    current: moneyString(current),
    target: moneyString(target),
    percent,
  };
}

export function recommendationsFrom(input: {
  allocation: AllocationPreview;
  budgets: BudgetSnapshot[];
  wishlist?: AffordabilityResult[];
  clarificationCount: number;
}): Recommendation[] {
  const items: Recommendation[] = [];
  for (const [index, proposal] of input.allocation.proposals.entries()) {
    if (proposal.amount === '0.00') continue;
    items.push({
      id: `alloc-${index}`,
      title: `Move ${proposal.amount} to ${proposal.destinationName}`,
      why: proposal.reason,
      amount: proposal.amount,
      impact: proposal.impact,
      action: 'Review allocation preview',
      kind: 'allocation',
    });
  }
  for (const budget of input.budgets.filter((item) => item.status === 'over' || item.status === 'near_limit')) {
    items.push({
      id: `budget-${budget.categoryId}`,
      title: `${budget.categoryName} is ${budget.status.replace('_', ' ')}`,
      why: `Spent ${budget.spent} of ${budget.limitAmount} (${budget.percentUsed}%).`,
      amount: budget.spent,
      impact: `Projected month-end spend is ${budget.projectedMonthEnd}.`,
      action: 'Review budget',
      kind: 'budget',
    });
  }
  for (const wish of input.wishlist ?? []) {
    items.push({
      id: `wish-${wish.itemName}`,
      title: wish.affordable ? `${wish.itemName} looks affordable` : `${wish.itemName} would slip savings`,
      why: wish.explanation,
      amount: wish.price,
      impact: wish.impact,
      action: 'Open wishlist',
      kind: 'wishlist',
    });
  }
  if (input.clarificationCount > 0) {
    items.push({
      id: 'clarify',
      title: `${input.clarificationCount} transaction${input.clarificationCount === 1 ? '' : 's'} need a category`,
      why: 'Low-confidence merchants should be confirmed so future imports learn the mapping.',
      amount: '0.00',
      impact: 'Confirming now improves later categorization.',
      action: 'Review transactions',
      kind: 'clarification',
    });
  }
  return items;
}

export function monthBounds(month: string): { start: Date; end: Date } {
  const [year, mon] = month.split('-').map(Number);
  const start = new Date(Date.UTC(year ?? 1970, (mon ?? 1) - 1, 1));
  const end = new Date(Date.UTC(year ?? 1970, mon ?? 1, 0, 23, 59, 59, 999));
  return { start, end };
}

export function sumMoney(values: string[]): string {
  return moneyString(add(...values));
}
