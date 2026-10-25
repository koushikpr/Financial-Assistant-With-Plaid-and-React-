import { describe, expect, it } from 'vitest';
import { categorizeTransaction, clarificationPrompt, normalizeMerchant } from './categorization.js';
import { buildBudgetSnapshot, projectedMonthEndSpend, reviewBudgetMonth } from './budget.js';
import { computeSurplus, previewAllocation } from './allocation.js';
import { evaluateAffordability } from './affordability.js';
import { detectSubscriptions } from './subscriptions.js';
import {
  matchInternalBankTransfers,
  mergeIndiaMoney,
  spendingTotalExcludingTransfers,
  summarizeTransfers,
} from './transfers.js';
import { leftoverSpendable, savingsProgress } from './dashboard.js';
import { isSavingsAccount, isSpendingAccount, isTaxReserveAccount } from './accounts.js';
import { estimatePayrollTax, isCountedTaxIncome, isPayrollIncome, taxReserveFrom } from './tax.js';
import { computeNetWorth, emergencyFundFrom } from './networth.js';
import { accountWidgets } from './coverage.js';
import { averageOf, buildSpendingPlanner, categoryShares, donutSlices } from './spending.js';

describe('categorization', () => {
  it('prefers user-confirmed merchant mappings over hints', () => {
    const result = categorizeTransaction({
      merchant: 'Whole Foods #123',
      rules: [
        {
          id: '1',
          merchantPattern: 'whole foods',
          normalizedMerchant: 'whole foods',
          categoryId: 'user-cat',
          categoryName: 'Groceries',
          confidence: 1,
          source: 'user',
        },
      ],
      categories: [{ id: 'sys', name: 'Groceries' }],
      aiGuess: { categoryId: 'ai', categoryName: 'Dining', confidence: 0.9 },
    });
    expect(result.categoryId).toBe('user-cat');
    expect(result.reason).toMatch(/user-confirmed/i);
  });

  it('asks the user when confidence is low', () => {
    const result = categorizeTransaction({
      merchant: 'XYZ LLC',
      rules: [],
      categories: [],
      aiGuess: { categoryId: 'x', categoryName: 'Other', confidence: 0.2 },
    });
    expect(result.status).toBe('needs_clarification');
    expect(clarificationPrompt({ amount: '47.82', merchant: 'XYZ', dateLabel: 'September 6' })).toContain(
      '$47.82',
    );
  });

  it('normalizes noisy merchant names', () => {
    expect(normalizeMerchant('WHOLE FOODS #882 POS')).toBe('whole foods');
  });

  it('maps core merchants into the right categories', () => {
    const categories = [
      { id: 'ride', name: 'Transportation' },
      { id: 'food', name: 'Dining' },
      { id: 'shop', name: 'Amazon / Shopping' },
      { id: 'groc', name: 'Groceries' },
      { id: 'india', name: 'Money sent to India' },
    ];
    expect(
      categorizeTransaction({ merchant: 'UBER *TRIP', rules: [], categories }).categoryName,
    ).toBe('Transportation');
    expect(
      categorizeTransaction({ merchant: 'UBER EATS', rules: [], categories }).categoryName,
    ).toBe('Dining');
    expect(
      categorizeTransaction({ merchant: 'WALMART.COM', rules: [], categories }).categoryName,
    ).toBe('Amazon / Shopping');
    expect(
      categorizeTransaction({ merchant: 'TRADER JOE\'S #512', rules: [], categories }).categoryName,
    ).toBe('Groceries');
    expect(
      categorizeTransaction({ merchant: 'CHIPOTLE 1234', rules: [], categories }).categoryName,
    ).toBe('Dining');
    expect(
      categorizeTransaction({ merchant: 'CYBRID-XPAT', rules: [], categories }).categoryName,
    ).toBe('Money sent to India');
  });
});

describe('budget', () => {
  it('projects month-end spend from elapsed days', () => {
    expect(
      projectedMonthEndSpend({
        spent: '150.00',
        asOf: new Date('2026-09-15T00:00:00Z'),
        month: '2026-09',
      }),
    ).toBe('300.00');
  });

  it('marks a budget over when spent exceeds the limit', () => {
    const snapshot = buildBudgetSnapshot({
      categoryId: '1',
      categoryName: 'Groceries',
      month: '2026-09',
      limitAmount: '400.00',
      spent: '420.00',
      asOf: new Date('2026-09-10T00:00:00Z'),
    });
    expect(snapshot.status).toBe('over');
    expect(snapshot.remaining).toBe('-20.00');
  });

  it('reviews monthly surplus versus excess across set budgets', () => {
    const review = reviewBudgetMonth([
      { limitAmount: '400.00', remaining: '80.00' },
      { limitAmount: '200.00', remaining: '-30.00' },
      { limitAmount: '0.00', remaining: '0.00' },
    ]);
    expect(review.surplus).toBe('80.00');
    expect(review.excess).toBe('30.00');
    expect(review.net).toBe('50.00');
    expect(review.status).toBe('surplus');
    expect(review.setCount).toBe(2);
  });
});

describe('allocation', () => {
  it('computes surplus after required spend and planned savings', () => {
    expect(
      computeSurplus({
        income: '5000.00',
        requiredSpending: '3200.00',
        plannedSavings: '800.00',
      }),
    ).toBe('1000.00');
  });

  it('proposes moving leftover budget toward the highest-priority goal', () => {
    const preview = previewAllocation({
      month: '2026-09',
      income: '5000',
      requiredSpending: '4000',
      plannedSavings: '500',
      budgets: [
        {
          categoryId: 'g',
          categoryName: 'Groceries',
          month: '2026-09',
          limitAmount: '400.00',
          spent: '300.00',
          remaining: '100.00',
          percentUsed: 75,
          projectedMonthEnd: '400.00',
          status: 'watch',
        },
      ],
      goals: [
        {
          id: 'ef',
          name: 'Emergency fund',
          priority: 'high',
          monthlyTarget: '500',
          currentAmount: '1000',
          targetAmount: '10000',
        },
      ],
    });
    expect(preview.surplus).toBe('500.00');
    expect(preview.proposals[0]?.destinationName).toBe('Emergency fund');
    expect(preview.proposals.some((item) => item.reason.includes('$100') || item.amount === '100.00')).toBe(
      true,
    );
  });
});

describe('affordability', () => {
  it('allows a purchase that stays within reserved savings', () => {
    const result = evaluateAffordability({
      itemName: 'Headphones',
      price: '180.00',
      availableMoney: '1200.00',
      upcomingFixedExpenses: '200.00',
      remainingFlexibleBudget: '400.00',
      plannedMonthlySavings: '300.00',
      daysRemainingInMonth: 20,
    });
    expect(result.affordable).toBe(true);
    expect(result.impact).toMatch(/remain on track/i);
    expect(result.estimatesLabeled).toBe(true);
  });

  it('reports days behind when a purchase breaks the savings plan', () => {
    const result = evaluateAffordability({
      itemName: 'TV',
      price: '900.00',
      availableMoney: '1000.00',
      upcomingFixedExpenses: '200.00',
      remainingFlexibleBudget: '100.00',
      plannedMonthlySavings: '400.00',
      daysRemainingInMonth: 20,
    });
    expect(result.affordable).toBe(false);
    expect(result.daysBehindSchedule).toBeGreaterThan(0);
    expect(result.impact).toMatch(/behind schedule/i);
  });
});

describe('transfers', () => {
  it('excludes India transfers from ordinary spending totals', () => {
    expect(
      spendingTotalExcludingTransfers({
        expenses: ['40.00', '12.50'],
        indiaTransferAmounts: ['200.00'],
      }),
    ).toBe('52.50');
    expect(
      spendingTotalExcludingTransfers({
        expenses: ['40.00'],
        indiaTransferAmounts: ['200.00'],
        includeTransfers: true,
      }),
    ).toBe('240.00');
  });

  it('summarizes monthly India totals', () => {
    const totals = summarizeTransfers(
      [
        {
          transferType: 'india',
          amount: '200.00',
          destinationAmount: '16600.00',
          fee: '4.99',
          transferDate: new Date('2026-09-02T00:00:00Z'),
        },
        {
          transferType: 'internal',
          amount: '50.00',
          destinationAmount: null,
          fee: null,
          transferDate: new Date('2026-09-03T00:00:00Z'),
        },
      ],
      { start: new Date('2026-09-01T00:00:00Z'), end: new Date('2026-09-30T23:59:59Z') },
    );
    expect(totals.count).toBe(1);
    expect(totals.usdAmount).toBe('200.00');
    expect(totals.inrAmount).toBe('16600.00');
  });

  it('folds Money sent to India transactions into transfer totals without double counting', () => {
    const merged = mergeIndiaMoney({
      transfers: [
        {
          transferType: 'india',
          amount: '250.00',
          destinationAmount: '21000.00',
          fee: null,
          transferDate: new Date('2026-09-08T00:00:00Z'),
        },
        {
          transferType: 'india',
          amount: '500.00',
          destinationAmount: '42000.00',
          fee: null,
          transferDate: new Date('2026-09-10T00:00:00Z'),
        },
      ],
      categorized: [{ amount: '250.00', date: new Date('2026-09-08T12:00:00Z') }],
    });
    const totals = summarizeTransfers(merged);
    expect(totals.count).toBe(2);
    expect(totals.usdAmount).toBe('750.00');
  });

  it('pairs the same amount leaving Chase with the deposit into Chime or Wells', () => {
    const matches = matchInternalBankTransfers([
      {
        id: 'out-chase',
        amount: '400.00',
        date: new Date('2026-09-04T12:00:00Z'),
        transactionType: 'expense',
        accountName: 'Chase Checking',
        institutionName: 'Chase',
      },
      {
        id: 'in-chime',
        amount: '400.00',
        date: new Date('2026-09-05T08:00:00Z'),
        transactionType: 'income',
        accountName: 'Chime Checking Account',
        institutionName: 'Chime',
      },
      {
        id: 'in-wells',
        amount: '250.00',
        date: new Date('2026-09-06T08:00:00Z'),
        transactionType: 'income',
        accountName: 'Wells Fargo Everyday Checking',
        institutionName: 'Wells Fargo',
      },
      {
        id: 'out-chime',
        amount: '250.00',
        date: new Date('2026-09-06T10:00:00Z'),
        transactionType: 'expense',
        accountName: 'Chime Checking Account',
        institutionName: 'Chime',
      },
    ]);
    expect(matches).toHaveLength(2);
    expect(matches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          outId: 'out-chase',
          inId: 'in-chime',
          fromBank: 'Chase',
          toBank: 'Chime',
          amount: '400.00',
        }),
        expect.objectContaining({
          outId: 'out-chime',
          inId: 'in-wells',
          fromBank: 'Chime',
          toBank: 'Wells Fargo',
          amount: '250.00',
        }),
      ]),
    );
  });

  it('does not pair two expenses or two incomes of the same amount', () => {
    expect(
      matchInternalBankTransfers([
        {
          id: 'a',
          amount: '80.00',
          date: new Date('2026-09-01T00:00:00Z'),
          transactionType: 'expense',
          accountName: 'Chase',
          institutionName: 'Chase',
        },
        {
          id: 'b',
          amount: '80.00',
          date: new Date('2026-09-01T00:00:00Z'),
          transactionType: 'expense',
          accountName: 'Chime',
          institutionName: 'Chime',
        },
      ]),
    ).toHaveLength(0);
  });
});

describe('subscriptions', () => {
  it('detects monthly recurring merchants', () => {
    const found = detectSubscriptions([
      { merchant: 'Netflix', amount: '15.49', date: new Date('2026-07-04'), accountId: 'a' },
      { merchant: 'Netflix', amount: '15.49', date: new Date('2026-08-04'), accountId: 'a' },
      { merchant: 'Netflix', amount: '15.49', date: new Date('2026-09-04'), accountId: 'a' },
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]?.frequency).toBe('monthly');
  });
});

describe('net worth and coverage', () => {
  it('subtracts credit balances from assets', () => {
    const snapshot = computeNetWorth([
      { type: 'checking', currentBalance: '2840.55' },
      { type: 'savings', currentBalance: '6200.00' },
      { type: 'credit', currentBalance: '400.00' },
    ]);
    expect(snapshot.assets).toBe('9040.55');
    expect(snapshot.liabilities).toBe('400.00');
    expect(snapshot.netWorth).toBe('8640.55');
  });

  it('uses US bank and card balances only, not other account types', () => {
    const snapshot = computeNetWorth([
      { type: 'checking', currentBalance: '1000.00' },
      { type: 'other', currentBalance: '50000.00' },
      { type: 'credit', currentBalance: '100.00' },
    ]);
    expect(snapshot.assets).toBe('1000.00');
    expect(snapshot.netWorth).toBe('900.00');
  });

  it('labels an account as buyable when it can cover a wishlist item', () => {
    const [account] = accountWidgets({
      accounts: [
        {
          id: 'chk',
          name: 'Everyday Checking',
          type: 'checking',
          currentBalance: '300.00',
          availableBalance: '300.00',
        },
      ],
      wishlist: [{ id: 'w1', name: 'Wishlist item 1', price: '300.00', priority: 'high' }],
    });
    expect(account?.labeledItem?.label).toBe('300.00/300.00 · Buyable');
    expect(account?.labeledItem?.buyable).toBe(true);
  });

  it('shows Wells Fargo current balance and set-aside over YTD tax', () => {
    const [wells] = accountWidgets({
      accounts: [
        {
          id: 'w1',
          name: 'Way2Save',
          type: 'savings',
          institutionName: 'Wells Fargo',
          currentBalance: '1620.40',
          availableBalance: '0.00',
        },
      ],
      wishlist: [],
      ytdTax: '8000.00',
    });
    expect(wells?.available).toBe('1620.40');
    expect(wells?.labeledItem?.label).toBe('1620.40/8000.00');
    expect(wells?.labeledItem?.itemName).toBe('YTD tax');
  });

  it('shows Chime balance over the emergency fund target only', () => {
    const [chime] = accountWidgets({
      accounts: [
        {
          id: 'c1',
          name: 'Chime Checking',
          type: 'checking',
          institutionName: 'Chime',
          currentBalance: '5000.00',
        },
      ],
      wishlist: [
        { id: 'a', name: 'Laptop', price: '1200.00' },
        { id: 'b', name: 'Trip', price: '800.00' },
      ],
      emergencyTarget: '10000.00',
    });
    expect(chime?.labeledItem?.label).toBe('5000.00/10000.00');
    expect(chime?.labeledItem?.itemName).toBe('Emergency');
  });

  it('finds the emergency fund and remaining amount', () => {
    const fund = emergencyFundFrom([
      { name: 'Travel', currentAmount: '200', targetAmount: '2000' },
      { name: 'Emergency fund', currentAmount: '2500', targetAmount: '10000' },
    ]);
    expect(fund?.allocated).toBe('2500.00');
    expect(fund?.remaining).toBe('7500.00');
    expect(fund?.percent).toBe(25);
  });

  it('uses Chime as emergency funds', () => {
    expect(isSavingsAccount('Chime Checking', 'Chime')).toBe(true);
    expect(isSpendingAccount('Chase Total Checking', 'Chase')).toBe(true);
    expect(isSpendingAccount('Chime Checking')).toBe(false);
    const fund = emergencyFundFrom(
      [{ name: 'Emergency fund', currentAmount: '100', targetAmount: '10000' }],
      { allocated: '4200.00', name: 'Chime' },
    );
    expect(fund?.name).toBe('Chime');
    expect(fund?.allocated).toBe('4200.00');
    expect(fund?.percent).toBe(42);
  });
});

describe('spending planner', () => {
  it('assigns percents that sum to about 100', () => {
    const shares = categoryShares([
      { name: 'Home', amount: '2643.95' },
      { name: 'Shopping', amount: '299.93' },
      { name: 'Groceries', amount: '145.83' },
    ]);
    expect(shares[0]?.name).toBe('Home');
    expect(shares[0]?.percent).toBe(85.6);
    expect(shares.reduce((sum, row) => sum + row.percent, 0)).toBeCloseTo(100, 0);
  });

  it('computes average monthly spending and gross net', () => {
    expect(averageOf(['100', '200', '300'])).toBe('200.00');
    const planner = buildSpendingPlanner({
      month: '2026-09',
      range: 'monthly',
      buckets: {
        '2026-09': { spent: '3578.49', income: '4200.00' },
        '2026-08': { spent: '3800.00', income: '4200.00' },
      },
      categories: [{ name: 'Groceries', amount: '145.83' }],
    });
    expect(planner.spent).toBe('3578.49');
    expect(planner.net).toBe('621.51');
    expect(planner.series).toHaveLength(6);
    expect(planner.series.at(-1)?.selected).toBe(true);
  });

  it('uses the calendar year and quarter for range views', () => {
    const yearly = buildSpendingPlanner({
      month: '2026-09',
      range: 'yearly',
      buckets: {
        '2026-01': { spent: '100.00', income: '200.00' },
        '2026-09': { spent: '50.00', income: '200.00' },
      },
      categories: [{ name: 'Groceries', amount: '150.00' }],
    });
    expect(yearly.series).toHaveLength(12);
    expect(yearly.title).toBe('2026 spending');
    expect(yearly.spent).toBe('150.00');

    const quarterly = buildSpendingPlanner({
      month: '2026-09',
      range: 'quarterly',
      buckets: {
        '2026-07': { spent: '10.00', income: '0' },
        '2026-09': { spent: '20.00', income: '0' },
      },
      categories: [],
    });
    expect(quarterly.series).toHaveLength(3);
    expect(quarterly.title).toBe('Q3 spending');
    expect(quarterly.spent).toBe('30.00');
  });
});

describe('tax estimates', () => {
  it('counts payroll deposits and ignores Zelle or PayPal', () => {
    expect(isPayrollIncome('ADP PAYROLL', 'DIRECT DEP')).toBe(true);
    expect(isPayrollIncome('GUSTO', 'salary')).toBe(true);
    expect(isPayrollIncome('Zelle payment from NAVYA')).toBe(false);
    expect(isPayrollIncome('PAYPAL INST XFER')).toBe(false);
    expect(isCountedTaxIncome('ACME CORP', null, 'income')).toBe(true);
    expect(isCountedTaxIncome('Zelle payment from NAVYA', null, 'income')).toBe(false);
    expect(isCountedTaxIncome('CHIME', 'ONLINE TRANSFER', 'transfer')).toBe(false);
  });

  it('applies 30% federal plus the selected state rate', () => {
    const ny = estimatePayrollTax({
      monthIncome: '10000.00',
      ytdIncome: '90000.00',
      monthsElapsed: 9,
      stateCode: 'NY',
    });
    expect(ny.federalRate).toBe(0.3);
    expect(ny.monthFederal).toBe('3000.00');
    expect(ny.monthState).toBe('685.00');
    expect(ny.monthTotal).toBe('3685.00');
    expect(ny.monthNet).toBe('6315.00');
    expect(ny.annualizedIncome).toBe('120000.00');

    const tx = estimatePayrollTax({
      monthIncome: '10000.00',
      ytdIncome: '10000.00',
      monthsElapsed: 1,
      stateCode: 'TX',
    });
    expect(tx.stateRate).toBe(0);
    expect(tx.monthState).toBe('0.00');
    expect(tx.monthTotal).toBe('3000.00');
  });

  it('treats Wells Fargo as the YTD tax set-aside account', () => {
    expect(isTaxReserveAccount('Way2Save', 'Wells Fargo')).toBe(true);
    expect(isTaxReserveAccount('Chase Total Checking')).toBe(false);
    const reserve = taxReserveFrom({
      ytdTax: '4000.00',
      accounts: [
        { name: 'Way2Save', institutionName: 'Wells Fargo', currentBalance: '2500.00' },
        { name: 'Chase', currentBalance: '8000.00' },
      ],
    });
    expect(reserve.setAside).toBe('2500.00');
    expect(reserve.ytdTax).toBe('4000.00');
    expect(reserve.remaining).toBe('1500.00');
    expect(reserve.percent).toBe(63);
  });
});

describe('donut slices', () => {
  it('keeps contiguous start and end fractions', () => {
    const slices = donutSlices([
      { name: 'Home', amount: '75.00', percent: 75, color: '#000' },
      { name: 'Food', amount: '25.00', percent: 25, color: '#111' },
    ]);
    expect(slices[0]?.start).toBe(0);
    expect(slices[0]?.end).toBe(0.75);
    expect(slices[1]?.end).toBe(1);
  });
});

describe('dashboard helpers', () => {
  it('computes leftover spendable and savings progress', () => {
    expect(
      leftoverSpendable({
        availableMoney: '2000',
        upcomingFixed: '800',
        plannedSavings: '400',
      }),
    ).toBe('800.00');
    expect(savingsProgress('2500', '10000').percent).toBe(25);
  });
});
