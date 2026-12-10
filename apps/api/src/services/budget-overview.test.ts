import { describe, expect, it } from 'vitest';
import { asOfForMonth, budgetReviewFacts, type BudgetOverview, type BudgetRow } from './budget-overview.js';

function row(name: string, limit: number, spent: number, extra: Partial<BudgetRow> = {}): BudgetRow {
  const hasBudget = limit > 0;
  return {
    categoryId: name,
    name,
    isCustom: false,
    budgetId: hasBudget ? `b-${name}` : null,
    hasBudget,
    limit: limit.toFixed(2),
    alertThreshold: 0.8,
    spent: spent.toFixed(2),
    remaining: (limit - spent).toFixed(2),
    percentUsed: hasBudget ? (spent / limit) * 100 : 0,
    status: hasBudget ? 'healthy' : 'unbudgeted',
    projectedMonthEnd: spent.toFixed(2),
    lastMonthSpent: '0.00',
    lastMonthLimit: '0.00',
    ...extra,
  };
}

function overview(rows: BudgetRow[], extra: Partial<BudgetOverview> = {}): BudgetOverview {
  return {
    month: '2026-12',
    previousMonth: '2026-11',
    isCurrentMonth: true,
    isPastMonth: false,
    dayOfMonth: 9,
    daysInMonth: 31,
    rows,
    totals: { budgeted: '0.00', spentOnBudgeted: '0.00', remaining: '0.00', spentTotal: '0.00' },
    uncategorizedSpent: '0.00',
    review: { surplus: '0.00', excess: '0.00', net: '0.00', status: 'even', setCount: 0 },
    budgetCount: rows.filter((item) => item.hasBudget).length,
    previousBudgetCount: 0,
    ...extra,
  };
}

describe('budgetReviewFacts', () => {
  const facts = budgetReviewFacts(
    overview([
      row('Dining', 200, 320, { lastMonthSpent: '180.00' }),
      row('Groceries', 500, 120, { projectedMonthEnd: '540.00' }),
      row('Transportation', 150, 40),
      row('Amazon / Shopping', 0, 75),
    ]),
  );

  it('lists categories that went over budget with the overage', () => {
    expect(facts.overBudget).toEqual([{ category: 'Dining', spent: '320.00', budget: '200.00', overBy: '120.00' }]);
  });

  it('lists categories still under budget, biggest cushion first', () => {
    expect(facts.underBudget.map((item) => [item.category, item.leftUnderBudget])).toEqual([
      ['Groceries', '380.00'],
      ['Transportation', '110.00'],
    ]);
  });

  it('flags categories on pace to exceed their budget this month', () => {
    expect(facts.onPaceToExceedBudget).toEqual([
      { category: 'Groceries', spent: '120.00', budget: '500.00', projectedMonthEnd: '540.00' },
    ]);
  });

  it('reports unbudgeted spending and the change versus last month for top categories', () => {
    expect(facts.spendingWithoutBudget).toEqual([{ category: 'Amazon / Shopping', spent: '75.00' }]);
    expect(facts.topSpendingCategories[0]).toMatchObject({ category: 'Dining', changeVsLastMonth: '140.00' });
    expect(facts.monthStatus).toBe('in progress (day 9 of 31)');
  });

  it('does not claim a pace warning for a finished month and notes when no budgets exist', () => {
    const past = budgetReviewFacts(
      overview([row('Groceries', 500, 120, { projectedMonthEnd: '540.00' })], { isCurrentMonth: false, isPastMonth: true }),
    );
    expect(past.onPaceToExceedBudget).toEqual([]);
    expect(past.monthStatus).toBe('complete');
    expect(budgetReviewFacts(overview([row('Dining', 0, 50)])).note).toMatch(/No budgets/);
  });
});

describe('asOfForMonth', () => {
  const now = new Date('2026-12-09T15:00:00Z');
  it('pins past months to their last day, future months to their first, and uses now for the current month', () => {
    expect(asOfForMonth('2026-11', now).toISOString()).toBe('2026-11-30T23:59:59.999Z');
    expect(asOfForMonth('2027-01', now).toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(asOfForMonth('2026-12', now)).toBe(now);
  });
});
