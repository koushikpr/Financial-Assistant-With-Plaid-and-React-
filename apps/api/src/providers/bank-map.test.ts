import { describe, expect, it } from 'vitest';
import { mapPlaidAccount, mapPlaidTransaction } from './bank-map.js';

describe('Plaid mapping', () => {
  it('maps depository checking to checking', () => {
    const account = mapPlaidAccount({
      account_id: 'acc_1',
      name: 'Plaid Checking',
      official_name: 'Plaid Gold Standard 0% Interest Checking',
      type: 'depository',
      subtype: 'checking',
      balances: { current: 110.0, available: 100.0, iso_currency_code: 'USD' },
    });
    expect(account.type).toBe('checking');
    expect(account.currentBalance).toBe('110.00');
    expect(account.availableBalance).toBe('100.00');
  });

  it('skips pending transactions and treats negative amounts as income', () => {
    expect(
      mapPlaidTransaction({
        transaction_id: 'tx_pending',
        account_id: 'acc_1',
        name: 'Pending',
        amount: 12,
        date: '2026-09-01',
        pending: true,
      }),
    ).toBeNull();

    const income = mapPlaidTransaction({
      transaction_id: 'tx_pay',
      account_id: 'acc_1',
      name: 'ACH CREDIT',
      merchant_name: 'Payroll',
      amount: -2400,
      date: '2026-09-01',
      personal_finance_category: { primary: 'INCOME' },
    });
    expect(income?.transactionType).toBe('income');
    expect(income?.amount).toBe('2400.00');
    expect(income?.merchant).toBe('Payroll');
  });

  it('treats credit card payments as transfers', () => {
    const base = { account_id: 'a', amount: 35, date: '2026-12-01' };
    expect(mapPlaidTransaction({ ...base, transaction_id: 't1', name: 'DISCOVER CAP ONE CRCARDPMT CA09DB318F59863 WEB ID: 9541719375' })?.transactionType).toBe('transfer');
    expect(mapPlaidTransaction({ ...base, transaction_id: 't2', name: 'Payment Thank You-Mobile', amount: -414.38 })?.transactionType).toBe('transfer');
    expect(
      mapPlaidTransaction({
        ...base,
        transaction_id: 't3',
        name: 'Card bill',
        personal_finance_category: { primary: 'LOAN_PAYMENTS', detailed: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' },
      })?.transactionType,
    ).toBe('transfer');
    expect(mapPlaidTransaction({ ...base, transaction_id: 't4', name: 'GEICO AUTOPAY' })?.transactionType).toBe('expense');
  });
});
