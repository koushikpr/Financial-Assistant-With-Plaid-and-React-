import { describe, expect, it } from 'vitest';
import { projectYearEnd } from './projection.js';

const base = {
  netWorthNow: '25000.00',
  ytdTaxOwed: '12000.00',
  combinedTaxRate: 0.3,
  additionalIncome: '7000',
  monthlySpending: '2000.00',
  now: new Date('2026-12-09T12:00:00.000Z'),
};

describe('projectYearEnd', () => {
  it('adds income, subtracts remaining spending and all estimated tax', () => {
    const result = projectYearEnd(base);
    expect(result.endDate).toBe('2026-12-31');
    expect(result.daysLeft).toBe(23);
    expect(result.taxOnAdditionalIncome).toBe('2100.00');
    expect(result.totalTaxOwed).toBe('14100.00');
    // 23 days ≈ 0.7556 months × $2,000 ≈ $1,511.17
    expect(result.projectedSpending).toBe('1511.17');
    expect(result.balanceBeforeTax).toBe('30488.83');
    expect(result.balanceAfterTax).toBe('16388.83');
  });

  it('returns breakdown lines that add up to the after-tax balance', () => {
    const result = projectYearEnd(base);
    const sum = result.breakdown.reduce((total, line) => total + Number(line.amount), 0);
    expect(sum.toFixed(2)).toBe(result.balanceAfterTax);
    expect(result.breakdown.map((line) => line.amount)).toEqual(['25000.00', '7000.00', '-1511.17', '-12000.00', '-2100.00']);
  });

  it('takes no tax from income that is already after tax', () => {
    const result = projectYearEnd({ ...base, additionalIncomeIsAfterTax: true });
    expect(result.taxOnAdditionalIncome).toBe('0.00');
    expect(result.totalTaxOwed).toBe('12000.00');
  });

  it('can leave spending out', () => {
    const result = projectYearEnd({ ...base, includeSpending: false });
    expect(result.projectedSpending).toBe('0.00');
    expect(result.balanceAfterTax).toBe('17900.00');
  });

  it('never projects negative time', () => {
    const result = projectYearEnd({ ...base, endDate: new Date('2026-01-01T00:00:00.000Z') });
    expect(result.daysLeft).toBe(0);
    expect(result.projectedSpending).toBe('0.00');
  });
});
