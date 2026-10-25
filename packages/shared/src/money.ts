import { Decimal } from 'decimal.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type MoneyInput = string | number | Decimal;

export function money(value: MoneyInput): Decimal {
  if (value instanceof Decimal) return value;
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error('Invalid monetary value');
  }
  return new Decimal(value);
}

export function moneyString(value: MoneyInput, places = 2): string {
  return money(value).toFixed(places);
}

export function add(...values: MoneyInput[]): Decimal {
  return values.reduce<Decimal>((sum, value) => sum.plus(money(value)), new Decimal(0));
}

export function subtract(left: MoneyInput, right: MoneyInput): Decimal {
  return money(left).minus(money(right));
}

export function multiply(left: MoneyInput, right: MoneyInput): Decimal {
  return money(left).times(money(right));
}

export function divide(left: MoneyInput, right: MoneyInput): Decimal {
  const denominator = money(right);
  if (denominator.isZero()) {
    throw new Error('Division by zero');
  }
  return money(left).dividedBy(denominator);
}

export function maxMoney(...values: MoneyInput[]): Decimal {
  return Decimal.max(...values.map((value) => money(value)));
}

export function minMoney(...values: MoneyInput[]): Decimal {
  return Decimal.min(...values.map((value) => money(value)));
}

export function isPositive(value: MoneyInput): boolean {
  return money(value).greaterThan(0);
}

export function isNegative(value: MoneyInput): boolean {
  return money(value).lessThan(0);
}

export function clampNonNegative(value: MoneyInput): Decimal {
  const amount = money(value);
  return amount.isNegative() ? new Decimal(0) : amount;
}

export function compareMoney(left: MoneyInput, right: MoneyInput): number {
  return money(left).comparedTo(money(right));
}

export { Decimal };
