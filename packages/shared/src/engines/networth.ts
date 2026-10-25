import { add, money, moneyString, subtract } from '../money.js';
import type { AccountType, EmergencyFundSnapshot, NetWorthSnapshot, PeriodDelta } from '../types.js';
import { savingsProgress } from './dashboard.js';

export function computeNetWorth(
  accounts: Array<{ type: AccountType; currentBalance: string }>,
): NetWorthSnapshot {
  const usBanks = accounts.filter(
    (account) => account.type === 'checking' || account.type === 'savings' || account.type === 'credit',
  );
  const assets = add(
    ...usBanks
      .filter((account) => account.type !== 'credit')
      .map((account) => account.currentBalance),
  );
  const liabilities = add(
    ...usBanks
      .filter((account) => account.type === 'credit')
      .map((account) => money(account.currentBalance).abs()),
  );
  return {
    assets: moneyString(assets),
    liabilities: moneyString(liabilities),
    netWorth: moneyString(subtract(assets, liabilities)),
  };
}

export function emergencyFundFrom(
  goals: Array<{ name: string; currentAmount: string; targetAmount: string }>,
  savings?: { allocated: string; name?: string } | null,
): EmergencyFundSnapshot | null {
  const goal =
    goals.find((item) => /emergency/i.test(item.name)) ??
    goals.find((item) => item.name.toLowerCase().includes('fund'));
  const allocated = savings?.allocated ?? goal?.currentAmount;
  if (!allocated) return null;
  const target = goal?.targetAmount ?? allocated;
  const progress = savingsProgress(allocated, target);
  return {
    name: savings?.name ?? goal?.name ?? 'Emergency fund',
    allocated: progress.current,
    target: progress.target,
    percent: progress.percent,
    remaining: moneyString(subtract(target, allocated)),
  };
}

export function periodDelta(current: string, previous: string): PeriodDelta {
  const change = subtract(current, previous);
  const prior = money(previous);
  return {
    current: moneyString(current),
    previous: moneyString(previous),
    change: moneyString(change),
    percentChange: prior.isZero() ? null : Number(change.dividedBy(prior).times(100).toFixed(1)),
  };
}

export function previousMonthKey(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (mon ?? 1) - 2, 1));
  const nextMonth = `${date.getUTCMonth() + 1}`.padStart(2, '0');
  return `${date.getUTCFullYear()}-${nextMonth}`;
}
