import { add, clampNonNegative, divide, money, moneyString, subtract } from '../money.js';
import type { AffordabilityResult } from '../types.js';

export interface AffordabilityInputs {
  itemName: string;
  price: string;
  availableMoney: string;
  upcomingFixedExpenses: string;
  remainingFlexibleBudget: string;
  plannedMonthlySavings: string;
  daysRemainingInMonth: number;
  targetDate?: Date | null;
  asOf?: Date;
}

export function evaluateAffordability(input: AffordabilityInputs): AffordabilityResult {
  const reserved = add(input.upcomingFixedExpenses, input.plannedMonthlySavings);
  const safeToSpend = clampNonNegative(subtract(input.availableMoney, reserved));
  const remainingFlexible = clampNonNegative(input.remainingFlexibleBudget);
  const ceiling = money(safeToSpend).lessThan(remainingFlexible)
    ? safeToSpend
    : remainingFlexible;
  const affordable = money(input.price).lessThanOrEqualTo(ceiling);
  const availableAfter = moneyString(subtract(input.availableMoney, input.price));

  let daysBehind: number | null = null;
  if (!affordable && money(input.plannedMonthlySavings).greaterThan(0)) {
    const shortfall = subtract(input.price, ceiling);
    const dailySavings = divide(
      input.plannedMonthlySavings,
      Math.max(input.daysRemainingInMonth, 1),
    );
    daysBehind = dailySavings.isZero()
      ? null
      : Math.max(1, Math.round(Number(shortfall.dividedBy(dailySavings).toFixed(0))));
  }

  const impact = affordable
    ? `You can afford this ${moneyString(input.price)} purchase and still remain on track for this month's savings target.`
    : daysBehind
      ? `Buying this now would put your savings goal approximately ${daysBehind} day${daysBehind === 1 ? '' : 's'} behind schedule.`
      : `Buying this now would use funds reserved for upcoming expenses or planned savings.`;

  return {
    affordable,
    itemName: input.itemName,
    price: moneyString(input.price),
    availableAfterPurchase: availableAfter,
    daysBehindSchedule: daysBehind,
    impact,
    explanation: `Available ${moneyString(input.availableMoney)} minus reserved fixed expenses and planned savings of ${moneyString(reserved)} leaves ${moneyString(ceiling)} that can be spent without breaking the current plan. This is an estimate.`,
    estimatesLabeled: true,
  };
}

export function daysRemainingInMonth(asOf = new Date()): number {
  const last = new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth() + 1, 0)).getUTCDate();
  return Math.max(1, last - asOf.getUTCDate() + 1);
}
