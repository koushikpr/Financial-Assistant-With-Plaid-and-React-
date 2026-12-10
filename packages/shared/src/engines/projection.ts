import { add, money, moneyString, multiply, subtract } from '../money.js';

const DAYS_PER_MONTH = 30.44;

export interface YearEndProjectionInput {
  /** Bank balances minus card balances today (US only; India excluded). */
  netWorthNow: string;
  /** Estimated tax owed on income received so far this year. */
  ytdTaxOwed: string;
  /** Combined federal + state rate used for the estimate (e.g. 0.3). */
  combinedTaxRate: number;
  /** Extra income expected before the end date. */
  additionalIncome: string;
  /** True when `additionalIncome` is already after tax (no tax taken from it). */
  additionalIncomeIsAfterTax?: boolean;
  /** Typical spending per month, used for the remaining time. */
  monthlySpending: string;
  /** Leave spending out (answer "how much will I have before expenses"). */
  includeSpending?: boolean;
  now: Date;
  /** Projection date. Defaults to December 31 of `now`'s year. */
  endDate?: Date;
}

export interface YearEndProjection {
  endDate: string;
  daysLeft: number;
  monthsLeft: number;
  netWorthNow: string;
  additionalIncome: string;
  taxOnAdditionalIncome: string;
  projectedSpending: string;
  /** Balance at the end date before paying any income tax. */
  balanceBeforeTax: string;
  /** Tax owed on this year's income so far plus the additional income. */
  totalTaxOwed: string;
  /** Balance at the end date after setting aside all estimated tax. */
  balanceAfterTax: string;
  /** Lines that add up exactly to `balanceAfterTax`, in order. */
  breakdown: Array<{ label: string; amount: string }>;
  assumptions: string[];
}

/**
 * Estimate what will be left by a date (default: year end) after expected income, typical
 * spending and estimated income tax. All figures are estimates from the app's flat tax rates.
 */
export function projectYearEnd(input: YearEndProjectionInput): YearEndProjection {
  const end = input.endDate ?? new Date(Date.UTC(input.now.getUTCFullYear(), 11, 31, 23, 59, 59));
  const daysLeft = Math.max(0, Math.ceil((end.getTime() - input.now.getTime()) / 86_400_000));
  const monthsLeft = daysLeft / DAYS_PER_MONTH;
  const rate = Math.min(Math.max(input.combinedTaxRate, 0), 1);
  const extra = money(input.additionalIncome);
  const taxOnExtra = input.additionalIncomeIsAfterTax ? money(0) : multiply(extra, rate);
  const spending = input.includeSpending === false ? money(0) : multiply(input.monthlySpending, monthsLeft);
  const beforeTax = subtract(add(input.netWorthNow, extra), spending);
  const totalTax = add(input.ytdTaxOwed, taxOnExtra);
  const neg = (value: Parameters<typeof money>[0]) => moneyString(money(value).negated());
  const breakdown = [
    { label: 'Current US balance (banks minus cards)', amount: moneyString(input.netWorthNow) },
    { label: 'Expected extra income', amount: moneyString(extra) },
    { label: 'Spending until the end date', amount: neg(spending) },
    { label: 'Tax owed on income earned so far this year', amount: neg(input.ytdTaxOwed) },
    { label: 'Tax on the extra income', amount: neg(taxOnExtra) },
  ].filter((line) => !money(line.amount).isZero() || line.label.startsWith('Current'));
  const ratePct = `${Math.round(rate * 1000) / 10}%`;

  return {
    endDate: end.toISOString().slice(0, 10),
    daysLeft,
    monthsLeft: Math.round(monthsLeft * 10) / 10,
    netWorthNow: moneyString(input.netWorthNow),
    additionalIncome: moneyString(extra),
    taxOnAdditionalIncome: moneyString(taxOnExtra),
    projectedSpending: moneyString(spending),
    balanceBeforeTax: moneyString(beforeTax),
    totalTaxOwed: moneyString(totalTax),
    balanceAfterTax: moneyString(subtract(beforeTax, totalTax)),
    breakdown,
    assumptions: [
      `Tax is estimated at a flat ${ratePct} (federal + state) on income the app counts as taxable; real brackets, deductions and withholding will differ.`,
      input.additionalIncomeIsAfterTax
        ? 'The extra income is treated as already after tax.'
        : 'The extra income is treated as before tax.',
      input.includeSpending === false
        ? 'Spending for the rest of the period is left out.'
        : `Spending continues at about ${moneyString(input.monthlySpending)} a month for the remaining ${Math.round(monthsLeft * 10) / 10} months.`,
      'Starts from current US bank balances minus card balances; money sent to India is not included.',
    ],
  };
}
