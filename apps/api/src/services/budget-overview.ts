import {
  budgetStatus,
  monthBounds,
  monthKey,
  previousMonthKey,
  reviewBudgetMonth,
  type BudgetMonthReview,
  type BudgetStatus,
} from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { buildBudgetSnapshots } from './analytics.js';
import { visibleCategories } from './categories.js';
import { confirmedSubscriptionMonthly } from './subscriptions.js';

export const NON_BUDGET_CATEGORIES = new Set(['Income', 'Income / withheld', 'Money sent to India', 'Credit Card Payment']);

/** Lump-sum categories: spreading spend evenly across the month would give a nonsense "on pace" figure. */
const FIXED_COST_CATEGORIES = new Set(['Rent', 'Bills & Utilities', 'Subscriptions']);

export type BudgetRowStatus = BudgetStatus | 'unbudgeted';

export interface BudgetRow {
  categoryId: string;
  name: string;
  isCustom: boolean;
  budgetId: string | null;
  hasBudget: boolean;
  limit: string;
  alertThreshold: number;
  spent: string;
  remaining: string;
  percentUsed: number;
  status: BudgetRowStatus;
  projectedMonthEnd: string;
  lastMonthSpent: string;
  lastMonthLimit: string;
  /** Subscriptions row only: monthly cost of confirmed subscriptions (from the Subscriptions page). */
  expectedFromSubscriptions?: string;
}

export interface BudgetOverview {
  month: string;
  previousMonth: string;
  isCurrentMonth: boolean;
  isPastMonth: boolean;
  dayOfMonth: number;
  daysInMonth: number;
  rows: BudgetRow[];
  totals: { budgeted: string; spentOnBudgeted: string; remaining: string; spentTotal: string };
  uncategorizedSpent: string;
  review: BudgetMonthReview;
  budgetCount: number;
  previousBudgetCount: number;
}

const money = (value: number) => (Math.round(value * 100) / 100).toFixed(2);

/** Snapshots project month-end spend from the as-of day, so past/future months need a pinned date. */
export function asOfForMonth(month: string, now = new Date()): Date {
  const current = monthKey(now);
  if (month < current) return monthBounds(month).end;
  if (month > current) return monthBounds(month).start;
  return now;
}

export async function buildBudgetOverview(
  userId: string,
  month: string,
  now = new Date(),
): Promise<BudgetOverview> {
  const previousMonth = previousMonthKey(month);
  const [categories, budgets, snapshots, previousSnapshots, previousBudgetCount, subscriptionMonthly] = await Promise.all([
    visibleCategories(userId),
    prisma.budget.findMany({ where: { userId, month } }),
    buildBudgetSnapshots(userId, month, asOfForMonth(month, now)),
    buildBudgetSnapshots(userId, previousMonth, asOfForMonth(previousMonth, now)),
    prisma.budget.count({ where: { userId, month: previousMonth, limitAmount: { gt: 0 } } }),
    confirmedSubscriptionMonthly(userId),
  ]);
  const plannedMonth = month >= monthKey(now);

  const budgetByCategory = new Map(budgets.map((budget) => [budget.categoryId, budget]));
  const snapshotByCategory = new Map(snapshots.map((snapshot) => [snapshot.categoryId, snapshot]));
  const previousByCategory = new Map(previousSnapshots.map((snapshot) => [snapshot.categoryId, snapshot]));
  const budgetable = categories.filter((category) => !NON_BUDGET_CATEGORIES.has(category.name));

  const rows: BudgetRow[] = budgetable.map((category) => {
    const budget = budgetByCategory.get(category.id);
    const snapshot = snapshotByCategory.get(category.id);
    const previous = previousByCategory.get(category.id);
    const hasBudget = Boolean(budget) && Number(budget?.limitAmount) > 0;
    const fixedCost = FIXED_COST_CATEGORIES.has(category.name);
    const percentUsed = hasBudget && snapshot ? snapshot.percentUsed : 0;
    const spent = snapshot?.spent ?? '0.00';
    // Subscriptions bill on their own schedule: this month will cost at least the confirmed total.
    const isSubscriptions = category.name === 'Subscriptions' && Number(subscriptionMonthly) > 0;
    const projected = fixedCost ? spent : (snapshot?.projectedMonthEnd ?? '0.00');
    return {
      categoryId: category.id,
      name: category.name,
      isCustom: category.userId !== null,
      budgetId: budget?.id ?? null,
      hasBudget,
      limit: hasBudget && budget ? Number(budget.limitAmount).toFixed(2) : '0.00',
      alertThreshold: budget ? Number(budget.alertThreshold) : 0.8,
      spent: snapshot?.spent ?? '0.00',
      remaining: hasBudget && snapshot ? snapshot.remaining : '0.00',
      percentUsed,
      status:
        hasBudget && snapshot
          ? fixedCost
            ? budgetStatus({ percentUsed, projectedOver: false, alertThreshold: Number(budget?.alertThreshold ?? 0.8) })
            : snapshot.status
          : 'unbudgeted',
      projectedMonthEnd:
        isSubscriptions && plannedMonth ? money(Math.max(Number(spent), Number(subscriptionMonthly))) : projected,
      lastMonthSpent: previous?.spent ?? '0.00',
      lastMonthLimit: previous?.limitAmount ?? '0.00',
      ...(isSubscriptions ? { expectedFromSubscriptions: subscriptionMonthly } : {}),
    };
  });

  rows.sort((a, b) => {
    const rank = (row: BudgetRow) =>
      row.hasBudget ? 0 : Number(row.spent) > 0 || row.expectedFromSubscriptions ? 1 : 2;
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (a.hasBudget) return b.percentUsed - a.percentUsed;
    if (Number(a.spent) !== Number(b.spent)) return Number(b.spent) - Number(a.spent);
    return a.name.localeCompare(b.name);
  });

  const rowIds = new Set(budgetable.map((category) => category.id));
  const uncategorizedSpent = snapshots
    .filter((snapshot) => !rowIds.has(snapshot.categoryId) && !NON_BUDGET_CATEGORIES.has(snapshot.categoryName))
    .reduce((sum, snapshot) => sum + Number(snapshot.spent), 0);

  const budgeted = rows.filter((row) => row.hasBudget);
  const budgetedTotal = budgeted.reduce((sum, row) => sum + Number(row.limit), 0);
  const spentOnBudgeted = budgeted.reduce((sum, row) => sum + Number(row.spent), 0);
  const spentTotal = rows.reduce((sum, row) => sum + Number(row.spent), 0) + uncategorizedSpent;
  const daysInMonth = monthBounds(month).end.getUTCDate();
  const current = monthKey(now);

  return {
    month,
    previousMonth,
    isCurrentMonth: month === current,
    isPastMonth: month < current,
    dayOfMonth: month === current ? now.getUTCDate() : month < current ? daysInMonth : 0,
    daysInMonth,
    rows,
    totals: {
      budgeted: money(budgetedTotal),
      spentOnBudgeted: money(spentOnBudgeted),
      remaining: money(budgetedTotal - spentOnBudgeted),
      spentTotal: money(spentTotal),
    },
    uncategorizedSpent: money(uncategorizedSpent),
    review: reviewBudgetMonth(budgeted.map((row) => ({ limitAmount: row.limit, remaining: row.remaining }))),
    budgetCount: budgeted.length,
    previousBudgetCount,
  };
}

/** Compact, aggregate-only budget picture for the AI: who overspent, who saved, where the money went. */
export function budgetReviewFacts(overview: BudgetOverview) {
  const budgeted = overview.rows.filter((row) => row.hasBudget);
  const spent = (row: BudgetRow) => Number(row.spent);
  const limit = (row: BudgetRow) => Number(row.limit);

  const over = budgeted
    .filter((row) => spent(row) > limit(row))
    .sort((a, b) => spent(b) - limit(b) - (spent(a) - limit(a)));
  const within = budgeted.filter((row) => spent(row) <= limit(row));
  const onPaceToExceed = overview.isCurrentMonth
    ? within.filter((row) => Number(row.projectedMonthEnd) > limit(row))
    : [];
  const under = [...within].sort((a, b) => limit(b) - spent(b) - (limit(a) - spent(a)));
  const unbudgeted = overview.rows
    .filter((row) => !row.hasBudget && spent(row) > 0)
    .sort((a, b) => spent(b) - spent(a));
  const top = overview.rows
    .filter((row) => spent(row) > 0)
    .sort((a, b) => spent(b) - spent(a))
    .slice(0, 6);

  return {
    month: overview.month,
    monthStatus: overview.isCurrentMonth
      ? `in progress (day ${overview.dayOfMonth} of ${overview.daysInMonth})`
      : overview.isPastMonth
        ? 'complete'
        : 'upcoming',
    totalBudgeted: overview.totals.budgeted,
    totalSpentOnBudgetedCategories: overview.totals.spentOnBudgeted,
    leftUnderBudgetOverall: overview.totals.remaining,
    totalSpentAllCategories: overview.totals.spentTotal,
    overBudget: over.slice(0, 8).map((row) => ({
      category: row.name,
      spent: row.spent,
      budget: row.limit,
      overBy: money(spent(row) - limit(row)),
    })),
    onPaceToExceedBudget: onPaceToExceed.slice(0, 8).map((row) => ({
      category: row.name,
      spent: row.spent,
      budget: row.limit,
      projectedMonthEnd: row.projectedMonthEnd,
    })),
    underBudget: under.slice(0, 8).map((row) => ({
      category: row.name,
      spent: row.spent,
      budget: row.limit,
      leftUnderBudget: money(limit(row) - spent(row)),
    })),
    spendingWithoutBudget: unbudgeted.slice(0, 8).map((row) => ({ category: row.name, spent: row.spent })),
    topSpendingCategories: top.map((row) => ({
      category: row.name,
      spent: row.spent,
      lastMonth: row.lastMonthSpent,
      changeVsLastMonth: money(spent(row) - Number(row.lastMonthSpent)),
    })),
    uncategorizedSpent: overview.uncategorizedSpent,
    ...(budgeted.length === 0 ? { note: 'No budgets are set for this month, so budget comparisons are unavailable.' } : {}),
  };
}
