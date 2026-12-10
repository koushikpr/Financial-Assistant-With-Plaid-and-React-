import { money } from '../money.js';
import { normalizeMerchant } from './categorization.js';
import type { SubscriptionFrequency } from '../types.js';

export interface RecurringCandidate {
  merchant: string;
  amount: string;
  dates: Date[];
  accountId: string;
}

export interface DetectedSubscription {
  merchant: string;
  amount: string;
  accountId: string;
  frequency: SubscriptionFrequency;
  confidence: number;
  nextExpectedDate: Date | null;
  lastChargeDate: Date | null;
}

function medianGapDays(dates: Date[]): number | null {
  if (dates.length < 2) return null;
  const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime());
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const current = sorted[i];
    if (!prev || !current) continue;
    gaps.push((current.getTime() - prev.getTime()) / 86_400_000);
  }
  if (gaps.length === 0) return null;
  gaps.sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  const left = gaps[mid - 1];
  const right = gaps[mid];
  if (gaps.length % 2 === 0 && left !== undefined && right !== undefined) {
    return (left + right) / 2;
  }
  return gaps[mid] ?? null;
}

export function inferFrequency(gapDays: number | null): SubscriptionFrequency {
  if (gapDays === null) return 'unknown';
  if (gapDays >= 5 && gapDays <= 9) return 'weekly';
  if (gapDays >= 25 && gapDays <= 35) return 'monthly';
  if (gapDays >= 350 && gapDays <= 380) return 'yearly';
  return 'unknown';
}

export function detectSubscriptions(
  transactions: Array<{ merchant: string; amount: string; date: Date; accountId: string }>,
): DetectedSubscription[] {
  const groups = new Map<string, RecurringCandidate>();
  for (const tx of transactions) {
    const key = `${normalizeMerchant(tx.merchant)}|${money(tx.amount).toFixed(2)}|${tx.accountId}`;
    const existing = groups.get(key);
    if (existing) {
      existing.dates.push(tx.date);
    } else {
      groups.set(key, {
        merchant: tx.merchant,
        amount: money(tx.amount).toFixed(2),
        dates: [tx.date],
        accountId: tx.accountId,
      });
    }
  }

  const detected: DetectedSubscription[] = [];
  for (const group of groups.values()) {
    if (group.dates.length < 2) continue;
    const gap = medianGapDays(group.dates);
    const frequency = inferFrequency(gap);
    if (frequency === 'unknown') continue;
    const last = [...group.dates].sort((a, b) => a.getTime() - b.getTime()).at(-1);
    const next = last && gap ? new Date(last.getTime() + gap * 86_400_000) : null;
    detected.push({
      merchant: group.merchant,
      amount: group.amount,
      accountId: group.accountId,
      frequency,
      confidence: group.dates.length >= 3 ? 0.86 : 0.68,
      nextExpectedDate: next,
      lastChargeDate: last ?? null,
    });
  }
  return detected;
}
