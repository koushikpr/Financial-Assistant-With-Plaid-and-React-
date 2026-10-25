import { add, money, moneyString, multiply } from '../money.js';
import type { TransferTotals } from '../types.js';
import { bankLabel, bankRole, type BankRole } from './accounts.js';

export interface TransferRecord {
  transferType: string;
  amount: string;
  destinationAmount: string | null;
  fee: string | null;
  transferDate: Date;
}

export function isIndiaTransfer(transferType: string): boolean {
  return transferType === 'india';
}

export function shouldExcludeFromSpending(transferType: string): boolean {
  return isIndiaTransfer(transferType) || transferType === 'internal';
}

export function deriveDestinationAmount(input: {
  amount: string;
  exchangeRate?: string | null;
  destinationAmount?: string | null;
}): string | null {
  if (input.destinationAmount) return moneyString(input.destinationAmount);
  if (input.exchangeRate) return moneyString(multiply(input.amount, input.exchangeRate), 2);
  return null;
}

export function mergeIndiaMoney(input: {
  transfers: TransferRecord[];
  categorized: Array<{ amount: string; date: Date }>;
}): TransferRecord[] {
  const fromTx: TransferRecord[] = input.categorized.map((row) => ({
    transferType: 'india',
    amount: row.amount,
    destinationAmount: null,
    fee: null,
    transferDate: row.date,
  }));
  const seen = new Set(
    fromTx.map((item) => `${item.transferDate.toISOString().slice(0, 10)}:${moneyString(item.amount)}`),
  );
  const extra = input.transfers.filter((item) => {
    if (!isIndiaTransfer(item.transferType)) return false;
    const key = `${item.transferDate.toISOString().slice(0, 10)}:${moneyString(item.amount)}`;
    return !seen.has(key);
  });
  return [...fromTx, ...extra];
}

export function summarizeTransfers(
  transfers: TransferRecord[],
  range?: { start: Date; end: Date },
): TransferTotals {
  const filtered = transfers.filter((transfer) => {
    if (!isIndiaTransfer(transfer.transferType)) return false;
    if (!range) return true;
    return transfer.transferDate >= range.start && transfer.transferDate <= range.end;
  });
  return {
    count: filtered.length,
    usdAmount: moneyString(add(...filtered.map((item) => item.amount))),
    inrAmount: moneyString(
      add(...filtered.map((item) => item.destinationAmount ?? '0')),
    ),
    fees: moneyString(add(...filtered.map((item) => item.fee ?? '0'))),
  };
}

export function spendingTotalExcludingTransfers(input: {
  expenses: string[];
  indiaTransferAmounts: string[];
  includeTransfers?: boolean;
}): string {
  if (input.includeTransfers) {
    return moneyString(add(...input.expenses, ...input.indiaTransferAmounts));
  }
  return moneyString(add(...input.expenses));
}

export function inRange(date: Date, start: Date, end: Date): boolean {
  return date >= start && date <= end;
}

export { money };

const INTERNAL_MATCH_MS = 5 * 24 * 60 * 60 * 1000;

export interface BankMove {
  id: string;
  amount: string;
  date: Date;
  transactionType: string;
  accountName: string;
  institutionName?: string | null;
  categoryName?: string | null;
}

export interface MatchedBankTransfer {
  outId: string;
  inId: string;
  amount: string;
  fromBank: string;
  toBank: string;
  fromRole: BankRole;
  toRole: BankRole;
  outDate: Date;
  inDate: Date;
}

function moveDirection(type: string): 'out' | 'in' | 'either' {
  if (type === 'expense') return 'out';
  if (type === 'income' || type === 'refund') return 'in';
  return 'either';
}

function pickOutIn<T extends { dir: 'out' | 'in' | 'either'; date: Date }>(a: T, b: T): [T, T] {
  if (a.dir === 'out' && b.dir !== 'out') return [a, b];
  if (b.dir === 'out' && a.dir !== 'out') return [b, a];
  if (a.dir === 'in' && b.dir !== 'in') return [b, a];
  if (b.dir === 'in' && a.dir !== 'in') return [a, b];
  return a.date <= b.date ? [a, b] : [b, a];
}

export function matchInternalBankTransfers(rows: BankMove[]): MatchedBankTransfer[] {
  const items = rows
    .filter((row) => {
      if (row.categoryName === 'Money sent to India') return false;
      const role = bankRole(row.accountName, row.institutionName);
      return role === 'tax' || role === 'savings' || role === 'spending';
    })
    .map((row) => ({
      ...row,
      amount: moneyString(row.amount),
      role: bankRole(row.accountName, row.institutionName),
      dir: moveDirection(row.transactionType),
    }));

  const candidates: Array<{ a: (typeof items)[number]; b: (typeof items)[number]; dist: number }> = [];
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      if (!a || !b) continue;
      if (a.amount !== b.amount) continue;
      if (a.role === b.role) continue;
      const dist = Math.abs(a.date.getTime() - b.date.getTime());
      if (dist > INTERNAL_MATCH_MS) continue;
      if (a.dir === 'out' && b.dir === 'out') continue;
      if (a.dir === 'in' && b.dir === 'in') continue;
      candidates.push({ a, b, dist });
    }
  }

  candidates.sort((left, right) => left.dist - right.dist || left.a.date.getTime() - right.a.date.getTime());
  const used = new Set<string>();
  const matches: MatchedBankTransfer[] = [];
  for (const { a, b } of candidates) {
    if (used.has(a.id) || used.has(b.id)) continue;
    used.add(a.id);
    used.add(b.id);
    const [out, inn] = pickOutIn(a, b);
    matches.push({
      outId: out.id,
      inId: inn.id,
      amount: out.amount,
      fromBank: bankLabel(out.accountName, out.institutionName),
      toBank: bankLabel(inn.accountName, inn.institutionName),
      fromRole: out.role,
      toRole: inn.role,
      outDate: out.date,
      inDate: inn.date,
    });
  }
  return matches.sort((left, right) => right.outDate.getTime() - left.outDate.getTime());
}
