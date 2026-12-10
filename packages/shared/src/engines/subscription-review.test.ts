import { describe, expect, it } from 'vitest';
import {
  assessSubscription,
  isStaleRecurringGroup,
  monthlyEquivalent,
  summarizeSubscriptions,
} from './subscription-review.js';

const d = (iso: string) => new Date(`${iso}T12:00:00.000Z`);
const monthly = { amount: '15.49', frequency: 'monthly' as const, status: 'confirmed' as const, reviewedAt: null };
const history = [
  { amount: '15.49', date: d('2026-09-05') },
  { amount: '15.49', date: d('2026-10-05') },
  { amount: '15.49', date: d('2026-11-05') },
];

describe('monthlyEquivalent', () => {
  it('normalizes weekly and yearly charges to a month', () => {
    expect(monthlyEquivalent('12.00', 'weekly').toFixed(2)).toBe('52.00');
    expect(monthlyEquivalent('120.00', 'yearly').toFixed(2)).toBe('10.00');
    expect(monthlyEquivalent('9.99', 'monthly').toFixed(2)).toBe('9.99');
  });
});

describe('assessSubscription', () => {
  it('asks to confirm a newly detected subscription', () => {
    const result = assessSubscription({ ...monthly, status: 'detected' }, history, d('2026-11-20'));
    expect(result.question).toEqual({ kind: 'confirm' });
    expect(result.lastChargeDate).toBe('2026-11-05');
    expect(result.chargeCount).toBe(3);
    expect(result.nextChargeDate).toBe('2026-12-05');
  });

  it('does not ask about a detected subscription that already ended', () => {
    const detected = { ...monthly, status: 'detected' as const };
    expect(assessSubscription(detected, history, d('2027-03-01'))).toMatchObject({ ended: true, question: null });
    expect(assessSubscription(detected, [], d('2026-11-20'))).toMatchObject({ ended: true, question: null });
  });

  it('stays quiet while the next charge is not yet late', () => {
    expect(assessSubscription(monthly, history, d('2026-12-09')).question).toBeNull();
  });

  it('asks whether it stopped once the charge is a week late', () => {
    expect(assessSubscription(monthly, history, d('2026-12-14')).question).toEqual({
      kind: 'missed',
      expectedOn: '2026-12-05',
    });
  });

  it('waits a full period after the user says it is still active', () => {
    const reviewed = { ...monthly, reviewedAt: d('2026-12-14') };
    expect(assessSubscription(reviewed, history, d('2027-01-10')).question).toBeNull();
    expect(assessSubscription(reviewed, history, d('2027-01-25')).question?.kind).toBe('missed');
  });

  it('flags a price change when a new amount arrives on the due date', () => {
    const charges = [...history, { amount: '17.99', date: d('2026-12-05') }];
    expect(assessSubscription(monthly, charges, d('2026-12-09')).question).toEqual({
      kind: 'price_changed',
      newAmount: '17.99',
      chargedOn: '2026-12-05',
    });
  });

  it('ignores an unrelated purchase from the same merchant mid-cycle', () => {
    const charges = [...history, { amount: '4.99', date: d('2026-11-18') }];
    expect(assessSubscription(monthly, charges, d('2026-11-25')).question).toBeNull();
  });

  it('drops the price question once answered', () => {
    const charges = [...history, { amount: '17.99', date: d('2026-12-05') }];
    const reviewed = { ...monthly, reviewedAt: d('2026-12-09') };
    expect(assessSubscription(reviewed, charges, d('2026-12-10')).question).toBeNull();
  });

  it('warns when a cancelled subscription charges again', () => {
    const cancelled = { ...monthly, status: 'cancelled' as const, reviewedAt: d('2026-11-10') };
    const charges = [...history, { amount: '15.49', date: d('2026-12-05') }];
    expect(assessSubscription(cancelled, charges, d('2026-12-09')).question).toEqual({
      kind: 'charged_after_cancel',
      chargedOn: '2026-12-05',
    });
    expect(assessSubscription(cancelled, history, d('2026-12-09')).question).toBeNull();
  });
});

describe('summarizeSubscriptions', () => {
  it('totals confirmed subscriptions monthly and keeps detected ones separate', () => {
    expect(
      summarizeSubscriptions([
        { status: 'confirmed', amount: '15.49', frequency: 'monthly' },
        { status: 'confirmed', amount: '120.00', frequency: 'yearly' },
        { status: 'detected', amount: '9.99', frequency: 'monthly' },
        { status: 'cancelled', amount: '50.00', frequency: 'monthly' },
        { status: 'ignored', amount: '5.00', frequency: 'monthly' },
        { status: 'detected', amount: '40.00', frequency: 'monthly', ended: true },
      ]),
    ).toEqual({ monthly: '25.49', yearly: '305.88', activeCount: 2, pendingMonthly: '9.99', pendingCount: 1 });
  });
});

describe('isStaleRecurringGroup', () => {
  const now = d('2026-12-09');
  it('skips a group that stopped three periods ago', () => {
    expect(isStaleRecurringGroup({ frequency: 'monthly', lastChargeDate: d('2026-08-01') }, false, now)).toBe(true);
  });
  it('skips an old price the merchant replaced', () => {
    expect(isStaleRecurringGroup({ frequency: 'monthly', lastChargeDate: d('2026-10-20') }, true, now)).toBe(true);
  });
  it('keeps a live group even when the merchant has other amounts', () => {
    expect(isStaleRecurringGroup({ frequency: 'monthly', lastChargeDate: d('2026-11-28') }, true, now)).toBe(false);
  });
});
