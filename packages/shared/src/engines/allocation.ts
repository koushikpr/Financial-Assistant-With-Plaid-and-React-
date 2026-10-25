import { add, clampNonNegative, money, moneyString, subtract } from '../money.js';
import type { AllocationPreview, AllocationProposal, BudgetSnapshot } from '../types.js';

export interface SavingsGoalInput {
  id: string;
  name: string;
  priority: 'low' | 'medium' | 'high';
  monthlyTarget: string | null;
  currentAmount: string;
  targetAmount: string;
}

export interface AllocationInputs {
  month: string;
  income: string;
  requiredSpending: string;
  plannedSavings: string;
  budgets: BudgetSnapshot[];
  goals: SavingsGoalInput[];
}

function priorityRank(priority: SavingsGoalInput['priority']): number {
  if (priority === 'high') return 0;
  if (priority === 'medium') return 1;
  return 2;
}

export function computeSurplus(input: {
  income: string;
  requiredSpending: string;
  plannedSavings: string;
}): string {
  return moneyString(
    clampNonNegative(subtract(subtract(input.income, input.requiredSpending), input.plannedSavings)),
  );
}

export function previewAllocation(input: AllocationInputs): AllocationPreview {
  const surplus = computeSurplus(input);
  const proposals: AllocationProposal[] = [];
  const leftoverBudgets = input.budgets
    .filter((budget) => money(budget.remaining).greaterThan(0) && budget.status !== 'over')
    .sort((a, b) => money(b.remaining).comparedTo(money(a.remaining)));

  const topGoal = [...input.goals]
    .filter((goal) => money(goal.currentAmount).lessThan(money(goal.targetAmount)))
    .sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority))[0];

  if (money(surplus).greaterThan(0) && topGoal) {
    proposals.push({
      amount: surplus,
      destinationType: 'savings_goal',
      destinationReferenceId: topGoal.id,
      destinationName: topGoal.name,
      reason: `After income, required spending, and planned savings, ${moneyString(surplus)} is unallocated.`,
      impact: `Moving ${moneyString(surplus)} to ${topGoal.name} keeps planned spending on track and increases that goal.`,
    });
  }

  for (const budget of leftoverBudgets.slice(0, 2)) {
    const amount = moneyString(budget.remaining);
    if (money(amount).lessThanOrEqualTo(0)) continue;
    const destination = topGoal
      ? {
          destinationType: 'savings_goal' as const,
          destinationReferenceId: topGoal.id,
          destinationName: topGoal.name,
        }
      : {
          destinationType: 'unallocated' as const,
          destinationReferenceId: null,
          destinationName: 'Unallocated',
        };
    proposals.push({
      amount,
      ...destination,
      reason: `You are ${amount} under your ${budget.categoryName} budget this month.`,
      impact: `Moving ${amount} toward ${destination.destinationName} does not affect other category budgets.`,
    });
  }

  if (proposals.length === 0) {
    proposals.push({
      amount: '0.00',
      destinationType: 'unallocated',
      destinationReferenceId: null,
      destinationName: 'Unallocated',
      reason: 'No surplus is available after required spending and planned savings.',
      impact: 'Keep current allocations as-is this month.',
    });
  }

  return {
    month: input.month,
    income: moneyString(input.income),
    requiredSpending: moneyString(input.requiredSpending),
    plannedSavings: moneyString(input.plannedSavings),
    surplus,
    proposals,
  };
}

export function requiredSpendingFrom(input: {
  rentAmount: string;
  subscriptionTotal: string;
  spentSoFar: string;
}): string {
  return moneyString(add(input.rentAmount, input.subscriptionTotal, input.spentSoFar));
}

export function plannedSavingsFrom(goals: SavingsGoalInput[]): string {
  return moneyString(add(...goals.map((goal) => goal.monthlyTarget ?? '0')));
}
