import { Decimal } from 'decimal.js';
import { money } from '../money.js';
import type { SubscriptionFrequency, SubscriptionStatus } from '../types.js';

const DAY_MS = 86_400_000;

/** Average days between charges for each billing frequency. */
export const SUBSCRIPTION_PERIOD_DAYS: Record<SubscriptionFrequency, number> = {
  weekly: 7,
  monthly: 30.44,
  yearly: 365.25,
  unknown: 30.44,
};

/** Days a charge may run late before we ask whether the subscription stopped. */
export const SUBSCRIPTION_GRACE_DAYS: Record<SubscriptionFrequency, number> = {
  weekly: 3,
  monthly: 7,
  yearly: 21,
  unknown: 7,
};

/** Monthly cost of one charge at the given frequency (weekly × 52 / 12, yearly / 12). */
export function monthlyEquivalent(amount: string, frequency: SubscriptionFrequency): Decimal {
  const value = money(amount);
  if (frequency === 'weekly') return value.times(52).dividedBy(12);
  if (frequency === 'yearly') return value.dividedBy(12);
  return value;
}

export interface SubscriptionCharge {
  amount: string;
  date: Date;
}

/** A question the subscriptions page should put to the user. */
export type SubscriptionQuestion =
  /** Newly detected: is this really a recurring subscription? */
  | { kind: 'confirm' }
  /** The expected charge never arrived: still active, or cancelled? */
  | { kind: 'missed'; expectedOn: string }
  /** A charge at a different amount arrived when this one was due: did the price change? */
  | { kind: 'price_changed'; newAmount: string; chargedOn: string }
  /** Marked cancelled, but the same charge showed up again. */
  | { kind: 'charged_after_cancel'; chargedOn: string };

export interface SubscriptionAssessment {
  lastChargeDate: string | null;
  lastChargeAmount: string | null;
  chargeCount: number;
  monthlyAmount: string;
  /** When the next charge is due, from the last real charge (or the user's last answer). */
  nextChargeDate: string | null;
  /** Detected, but it has not charged in over three periods (or never matched a charge): it already ended. */
  ended: boolean;
  question: SubscriptionQuestion | null;
}

function sameAmount(a: string, b: string) {
  return money(a).minus(money(b)).abs().lessThan(0.01);
}

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Work out whether a subscription needs the user's attention.
 *
 * @param sub - Stored subscription (amount, frequency, status, when the user last answered a question)
 * @param charges - Expense charges from the same merchant and account, excluding amounts that belong
 *   to a different subscription from that merchant
 * @param now - Current time
 */
export function assessSubscription(
  sub: {
    amount: string;
    frequency: SubscriptionFrequency;
    status: SubscriptionStatus;
    reviewedAt: Date | null;
  },
  charges: readonly SubscriptionCharge[],
  now: Date,
): SubscriptionAssessment {
  const sorted = [...charges].sort((a, b) => a.date.getTime() - b.date.getTime());
  const matching = sorted.filter((charge) => sameAmount(charge.amount, sub.amount));
  const lastMatch = matching.at(-1) ?? null;
  const reviewedAt = sub.reviewedAt?.getTime() ?? Number.NEGATIVE_INFINITY;
  const periodMs = SUBSCRIPTION_PERIOD_DAYS[sub.frequency] * DAY_MS;
  const graceMs = SUBSCRIPTION_GRACE_DAYS[sub.frequency] * DAY_MS;
  const anchor = lastMatch ? Math.max(lastMatch.date.getTime(), reviewedAt) : null;
  const ended =
    sub.status === 'detected' && (!lastMatch || now.getTime() - lastMatch.date.getTime() > 3 * periodMs);
  const base = {
    lastChargeDate: lastMatch ? isoDay(lastMatch.date) : null,
    lastChargeAmount: lastMatch ? money(lastMatch.amount).toFixed(2) : null,
    chargeCount: matching.length,
    monthlyAmount: monthlyEquivalent(sub.amount, sub.frequency).toFixed(2),
    nextChargeDate: anchor !== null ? isoDay(new Date(anchor + periodMs)) : null,
    ended,
  };

  if (sub.status === 'ignored') return { ...base, question: null };

  if (sub.status === 'cancelled') {
    const after = matching.find((charge) => charge.date.getTime() > reviewedAt);
    return {
      ...base,
      question: after ? { kind: 'charged_after_cancel', chargedOn: isoDay(after.date) } : null,
    };
  }

  if (sub.status === 'detected') return { ...base, question: ended ? null : { kind: 'confirm' } };

  if (!lastMatch || anchor === null) return { ...base, question: null };

  // Price changes are judged from the last real charge; an answer only resets the "missed" clock.
  const due = lastMatch.date.getTime() + periodMs;
  const changed = sorted.find(
    (charge) =>
      charge.date.getTime() > lastMatch.date.getTime() &&
      charge.date.getTime() > reviewedAt &&
      Math.abs(charge.date.getTime() - due) <= graceMs &&
      !sameAmount(charge.amount, sub.amount),
  );
  if (changed) {
    return {
      ...base,
      question: {
        kind: 'price_changed',
        newAmount: money(changed.amount).toFixed(2),
        chargedOn: isoDay(changed.date),
      },
    };
  }

  const expected = anchor + periodMs;
  if (now.getTime() > expected + graceMs) {
    return { ...base, question: { kind: 'missed', expectedOn: isoDay(new Date(expected)) } };
  }
  return { ...base, question: null };
}

export interface SubscriptionTotals {
  /** Confirmed subscriptions, as a monthly cost. */
  monthly: string;
  /** Confirmed subscriptions, as a yearly cost. */
  yearly: string;
  activeCount: number;
  /** Detected but not yet confirmed, as a monthly cost. */
  pendingMonthly: string;
  pendingCount: number;
}

/** Totals for the subscriptions page header. Cancelled and ignored rows are left out. */
export function summarizeSubscriptions(
  rows: readonly {
    status: SubscriptionStatus;
    amount: string;
    frequency: SubscriptionFrequency;
    ended?: boolean;
  }[],
): SubscriptionTotals {
  let monthly = new Decimal(0);
  let pending = new Decimal(0);
  let activeCount = 0;
  let pendingCount = 0;
  for (const row of rows) {
    if (row.status === 'confirmed') {
      monthly = monthly.plus(monthlyEquivalent(row.amount, row.frequency));
      activeCount += 1;
    } else if (row.status === 'detected' && !row.ended) {
      pending = pending.plus(monthlyEquivalent(row.amount, row.frequency));
      pendingCount += 1;
    }
  }
  return {
    monthly: monthly.toFixed(2),
    yearly: monthly.times(12).toFixed(2),
    activeCount,
    pendingMonthly: pending.toFixed(2),
    pendingCount,
  };
}

/**
 * True when a detected recurring group should not become a new subscription: it stopped long
 * ago, or the merchant kept charging this account at a different amount after it stopped
 * (an old price).
 *
 * @param group - Detected recurring group
 * @param laterChargeAtOtherAmount - The same merchant and account charged a different amount after the group's last charge
 * @param now - Current time
 */
export function isStaleRecurringGroup(
  group: { frequency: SubscriptionFrequency; lastChargeDate: Date },
  laterChargeAtOtherAmount: boolean,
  now: Date,
): boolean {
  const period = SUBSCRIPTION_PERIOD_DAYS[group.frequency] * DAY_MS;
  const grace = SUBSCRIPTION_GRACE_DAYS[group.frequency] * DAY_MS;
  const silentFor = now.getTime() - group.lastChargeDate.getTime();
  if (silentFor > 3 * period) return true;
  return laterChargeAtOtherAmount && silentFor > period + grace;
}
