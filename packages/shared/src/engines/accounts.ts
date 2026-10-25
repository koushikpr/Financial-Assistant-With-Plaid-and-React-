import { add, moneyString } from '../money.js';

export type BankRole = 'tax' | 'savings' | 'spending' | 'other';

function haystack(name: string, institutionName?: string | null) {
  return `${name} ${institutionName ?? ''}`.toLowerCase();
}

export function isTaxReserveAccount(name: string, institutionName?: string | null): boolean {
  const text = haystack(name, institutionName);
  return text.includes('wells fargo') || text.includes('wellsfargo') || /\bwells\b/.test(text);
}

export function isSavingsAccount(name: string, institutionName?: string | null): boolean {
  return haystack(name, institutionName).includes('chime');
}

export function isSpendingAccount(name: string, institutionName?: string | null): boolean {
  return haystack(name, institutionName).includes('chase');
}

export function isEarmarkedAccount(name: string, institutionName?: string | null): boolean {
  return isTaxReserveAccount(name, institutionName) || isSavingsAccount(name, institutionName);
}

export function bankRole(name: string, institutionName?: string | null): BankRole {
  if (isTaxReserveAccount(name, institutionName)) return 'tax';
  if (isSavingsAccount(name, institutionName)) return 'savings';
  if (isSpendingAccount(name, institutionName)) return 'spending';
  return 'other';
}

export function isTrackedUsBank(name: string, institutionName?: string | null): boolean {
  return bankRole(name, institutionName) !== 'other';
}

export function bankLabel(name: string, institutionName?: string | null): string {
  const role = bankRole(name, institutionName);
  if (role === 'tax') return 'Wells Fargo';
  if (role === 'savings') return 'Chime';
  if (role === 'spending') return 'Chase';
  return name;
}

export function sumAccountBalances(
  accounts: Array<{ name: string; institutionName?: string | null; balance: string }>,
  match: (name: string, institutionName?: string | null) => boolean,
) {
  return moneyString(
    add(
      '0',
      ...accounts.filter((account) => match(account.name, account.institutionName)).map((account) => account.balance),
    ),
  );
}
