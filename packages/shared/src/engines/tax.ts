import { add, money, moneyString, multiply, subtract } from '../money.js';
import { isTaxReserveAccount } from './accounts.js';
import { normalizeMerchant } from './categorization.js';

export const FEDERAL_TAX_RATE = 0.3;

const PAYROLL_TOKENS = [
  'payroll',
  'direct dep',
  'direct deposit',
  'dir dep',
  'dirdep',
  'salary',
  'paycheck',
  'pay cheque',
  'wages',
  'adp',
  'gusto',
  'paychex',
  'paylocity',
  'rippling',
  'workday',
  'intuit payroll',
  'square payroll',
];

const PAYROLL_EXCLUDE = ['paypal', 'venmo', 'zelle', 'cash app', 'apple pay', 'google pay', 'cybrid'];

export const US_STATE_TAX = [
  { code: 'AL', name: 'Alabama', rate: 0.05 },
  { code: 'AK', name: 'Alaska', rate: 0 },
  { code: 'AZ', name: 'Arizona', rate: 0.025 },
  { code: 'AR', name: 'Arkansas', rate: 0.044 },
  { code: 'CA', name: 'California', rate: 0.093 },
  { code: 'CO', name: 'Colorado', rate: 0.044 },
  { code: 'CT', name: 'Connecticut', rate: 0.0699 },
  { code: 'DE', name: 'Delaware', rate: 0.066 },
  { code: 'DC', name: 'Washington DC', rate: 0.085 },
  { code: 'FL', name: 'Florida', rate: 0 },
  { code: 'GA', name: 'Georgia', rate: 0.0549 },
  { code: 'HI', name: 'Hawaii', rate: 0.11 },
  { code: 'ID', name: 'Idaho', rate: 0.058 },
  { code: 'IL', name: 'Illinois', rate: 0.0495 },
  { code: 'IN', name: 'Indiana', rate: 0.0305 },
  { code: 'IA', name: 'Iowa', rate: 0.057 },
  { code: 'KS', name: 'Kansas', rate: 0.057 },
  { code: 'KY', name: 'Kentucky', rate: 0.04 },
  { code: 'LA', name: 'Louisiana', rate: 0.0425 },
  { code: 'ME', name: 'Maine', rate: 0.0715 },
  { code: 'MD', name: 'Maryland', rate: 0.0575 },
  { code: 'MA', name: 'Massachusetts', rate: 0.05 },
  { code: 'MI', name: 'Michigan', rate: 0.0425 },
  { code: 'MN', name: 'Minnesota', rate: 0.0985 },
  { code: 'MS', name: 'Mississippi', rate: 0.047 },
  { code: 'MO', name: 'Missouri', rate: 0.048 },
  { code: 'MT', name: 'Montana', rate: 0.059 },
  { code: 'NE', name: 'Nebraska', rate: 0.0584 },
  { code: 'NV', name: 'Nevada', rate: 0 },
  { code: 'NH', name: 'New Hampshire', rate: 0 },
  { code: 'NJ', name: 'New Jersey', rate: 0.0637 },
  { code: 'NM', name: 'New Mexico', rate: 0.059 },
  { code: 'NY', name: 'New York', rate: 0.0685 },
  { code: 'NC', name: 'North Carolina', rate: 0.0475 },
  { code: 'ND', name: 'North Dakota', rate: 0.029 },
  { code: 'OH', name: 'Ohio', rate: 0.0399 },
  { code: 'OK', name: 'Oklahoma', rate: 0.0475 },
  { code: 'OR', name: 'Oregon', rate: 0.099 },
  { code: 'PA', name: 'Pennsylvania', rate: 0.0307 },
  { code: 'RI', name: 'Rhode Island', rate: 0.0599 },
  { code: 'SC', name: 'South Carolina', rate: 0.064 },
  { code: 'SD', name: 'South Dakota', rate: 0 },
  { code: 'TN', name: 'Tennessee', rate: 0 },
  { code: 'TX', name: 'Texas', rate: 0 },
  { code: 'UT', name: 'Utah', rate: 0.0465 },
  { code: 'VT', name: 'Vermont', rate: 0.0875 },
  { code: 'VA', name: 'Virginia', rate: 0.0575 },
  { code: 'WA', name: 'Washington', rate: 0 },
  { code: 'WV', name: 'West Virginia', rate: 0.065 },
  { code: 'WI', name: 'Wisconsin', rate: 0.0765 },
  { code: 'WY', name: 'Wyoming', rate: 0 },
] as const;

export type UsStateCode = (typeof US_STATE_TAX)[number]['code'];

export function isPayrollIncome(merchant: string, description?: string | null): boolean {
  const haystack = normalizeMerchant(`${merchant} ${description ?? ''}`);
  if (!haystack) return false;
  if (isExcludedFromTaxIncome(merchant, description)) return false;
  return PAYROLL_TOKENS.some((token) => haystack.includes(normalizeMerchant(token)));
}

export function isExcludedFromTaxIncome(merchant: string, description?: string | null): boolean {
  const haystack = normalizeMerchant(`${merchant} ${description ?? ''}`);
  if (!haystack) return false;
  return PAYROLL_EXCLUDE.some((token) => haystack.includes(normalizeMerchant(token)));
}

export function isCountedTaxIncome(
  merchant: string,
  description?: string | null,
  transactionType?: string | null,
): boolean {
  if (transactionType === 'transfer') return false;
  if (isExcludedFromTaxIncome(merchant, description)) return false;
  if (transactionType === 'income') return true;
  return isPayrollIncome(merchant, description);
}

export function stateTaxInfo(code?: string | null) {
  if (!code) return null;
  return US_STATE_TAX.find((item) => item.code === code.toUpperCase()) ?? null;
}

export function resolveStateRate(input: { stateCode?: string | null; overrideRate?: string | number | null }): number {
  if (input.overrideRate !== null && input.overrideRate !== undefined && input.overrideRate !== '') {
    const value = Number(input.overrideRate);
    if (Number.isFinite(value) && value >= 0) return value > 1 ? value / 100 : value;
  }
  return stateTaxInfo(input.stateCode)?.rate ?? 0;
}

export interface TaxDeposit {
  id: string;
  merchant: string;
  amount: string;
  date: string;
}

export interface TaxEstimate {
  federalRate: number;
  stateCode: string | null;
  stateName: string | null;
  stateRate: number;
  combinedRate: number;
  monthIncome: string;
  ytdIncome: string;
  monthFederal: string;
  monthState: string;
  monthTotal: string;
  monthNet: string;
  ytdFederal: string;
  ytdState: string;
  ytdTotal: string;
  ytdNet: string;
  annualizedIncome: string;
  annualizedFederal: string;
  annualizedState: string;
  annualizedTotal: string;
  annualizedNet: string;
}

export function taxReserveFrom(input: {
  ytdTax: string;
  accounts: Array<{ name: string; institutionName?: string | null; currentBalance: string }>;
}) {
  const reserved = input.accounts.filter((account) =>
    isTaxReserveAccount(account.name, account.institutionName),
  );
  const setAside = moneyString(add('0', ...reserved.map((account) => account.currentBalance)));
  const ytdTax = moneyString(input.ytdTax);
  const gap = subtract(ytdTax, setAside);
  const remaining = gap.isNegative() ? '0.00' : moneyString(gap);
  const surplus = gap.isNegative() ? moneyString(gap.abs()) : '0.00';
  const owed = money(ytdTax);
  const percent = owed.isZero()
    ? money(setAside).isZero()
      ? 0
      : 100
    : Math.min(100, Math.round(Number(money(setAside).dividedBy(owed).times(100).toFixed(0))));
  return {
    ytdTax,
    setAside,
    remaining,
    surplus,
    percent,
    funded: money(setAside).greaterThanOrEqualTo(owed) && !owed.isZero(),
    accountNames: reserved.map((account) => account.name),
  };
}

export function estimatePayrollTax(input: {
  monthIncome: string;
  ytdIncome: string;
  monthsElapsed: number;
  stateCode?: string | null;
  overrideRate?: string | number | null;
}): TaxEstimate {
  const state = stateTaxInfo(input.stateCode);
  const stateRate = resolveStateRate({ stateCode: input.stateCode, overrideRate: input.overrideRate });
  const federalRate = FEDERAL_TAX_RATE;
  const combinedRate = federalRate + stateRate;
  const months = Math.max(1, input.monthsElapsed);
  const annualizedIncome = moneyString(multiply(input.ytdIncome, 12 / months));

  function slice(income: string) {
    const federal = moneyString(multiply(income, federalRate));
    const stateTax = moneyString(multiply(income, stateRate));
    const total = moneyString(add(federal, stateTax));
    return {
      federal,
      state: stateTax,
      total,
      net: moneyString(subtract(income, total)),
    };
  }

  const month = slice(input.monthIncome);
  const ytd = slice(input.ytdIncome);
  const year = slice(annualizedIncome);

  return {
    federalRate,
    stateCode: state?.code ?? input.stateCode?.toUpperCase() ?? null,
    stateName: state?.name ?? null,
    stateRate,
    combinedRate,
    monthIncome: moneyString(input.monthIncome),
    ytdIncome: moneyString(input.ytdIncome),
    monthFederal: month.federal,
    monthState: month.state,
    monthTotal: month.total,
    monthNet: month.net,
    ytdFederal: ytd.federal,
    ytdState: ytd.state,
    ytdTotal: ytd.total,
    ytdNet: ytd.net,
    annualizedIncome,
    annualizedFederal: year.federal,
    annualizedState: year.state,
    annualizedTotal: year.total,
    annualizedNet: year.net,
  };
}

export { money };
