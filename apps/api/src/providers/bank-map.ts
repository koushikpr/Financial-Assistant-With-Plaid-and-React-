import { isCreditCardPayment } from '@finance-os/shared';
import type { AccountType, TransactionType } from '@prisma/client';
import type { BankAccountSnapshot, BankTransactionSnapshot } from './bank.js';

export type PlaidAccountInput = {
  account_id: string;
  name: string;
  official_name?: string | null;
  type: string;
  subtype?: string | null;
  balances: {
    current?: number | null;
    available?: number | null;
    iso_currency_code?: string | null;
  };
};

export type PlaidTransactionInput = {
  transaction_id: string;
  account_id: string;
  name: string;
  merchant_name?: string | null;
  amount: number;
  date: string;
  pending?: boolean;
  iso_currency_code?: string | null;
  personal_finance_category?: { primary?: string | null; detailed?: string | null } | null;
};

export function mapPlaidAccountType(type: string, subtype?: string | null): AccountType {
  if (type === 'credit') return 'credit';
  if (subtype === 'checking') return 'checking';
  if (subtype === 'savings') return 'savings';
  if (type === 'depository' && subtype === 'cd') return 'savings';
  return 'other';
}

export function mapPlaidAccount(account: PlaidAccountInput): BankAccountSnapshot {
  return {
    externalAccountId: account.account_id,
    name: account.name,
    officialName: account.official_name,
    type: mapPlaidAccountType(account.type, account.subtype),
    subtype: account.subtype,
    currency: account.balances.iso_currency_code ?? 'USD',
    currentBalance: Number(account.balances.current ?? 0).toFixed(2),
    availableBalance:
      account.balances.available == null ? null : Number(account.balances.available).toFixed(2),
  };
}

export function mapPlaidTransactionType(input: PlaidTransactionInput): TransactionType {
  const primary = input.personal_finance_category?.primary ?? '';
  if (primary === 'INCOME' || primary === 'INCOME_WAGES') return 'income';
  if (primary.includes('TRANSFER')) return 'transfer';
  // Paying a credit card moves money between your own accounts.
  if ((input.personal_finance_category?.detailed ?? '').includes('CREDIT_CARD_PAYMENT')) return 'transfer';
  if (isCreditCardPayment(input.merchant_name || input.name, input.name)) return 'transfer';
  if (input.amount < 0) return 'income';
  return 'expense';
}

export function mapPlaidTransaction(input: PlaidTransactionInput): BankTransactionSnapshot | null {
  if (input.pending) return null;
  return {
    externalTransactionId: input.transaction_id,
    externalAccountId: input.account_id,
    merchant: input.merchant_name || input.name,
    description: input.name,
    amount: Math.abs(input.amount).toFixed(2),
    date: input.date,
    transactionType: mapPlaidTransactionType(input),
    currency: input.iso_currency_code ?? 'USD',
  };
}
