import {
  assessSubscription,
  detectSubscriptions,
  isStaleRecurringGroup,
  money,
  monthlyEquivalent,
  normalizeMerchant,
  type SubscriptionAssessment,
  type SubscriptionCharge,
} from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { asMoney } from '../lib/serialize.js';
import { visibleCategories } from './categories.js';

/** Key that groups charges from one merchant on one account. */
function chargeKey(merchant: string, accountId: string) {
  return `${normalizeMerchant(merchant)}|${accountId}`;
}

function chargesByMerchant(
  transactions: readonly { merchant: string; accountId: string; amount: unknown; transactionDate: Date }[],
) {
  const groups = new Map<string, SubscriptionCharge[]>();
  for (const tx of transactions) {
    const key = chargeKey(tx.merchant, tx.accountId);
    const list = groups.get(key) ?? [];
    list.push({ amount: asMoney(tx.amount as never), date: tx.transactionDate });
    groups.set(key, list);
  }
  return groups;
}

export async function refreshDetectedSubscriptions(userId: string, now = new Date()) {
  const transactions = await prisma.transaction.findMany({
    where: { userId, transactionType: 'expense' },
  });
  const charges = chargesByMerchant(transactions);
  const detected = detectSubscriptions(
    transactions.map((tx) => ({
      merchant: tx.merchant,
      amount: asMoney(tx.amount),
      date: tx.transactionDate,
      accountId: tx.accountId,
    })),
  );
  for (const item of detected) {
    const existing = await prisma.subscription.findFirst({
      where: { userId, merchant: item.merchant, accountId: item.accountId, amount: item.amount },
    });
    if (existing) {
      await prisma.subscription.update({
        where: { id: existing.id },
        data: {
          frequency: item.frequency,
          confidence: item.confidence,
          nextExpectedDate: item.nextExpectedDate,
        },
      });
      continue;
    }
    // Do not surface a recurring charge that already stopped, or an old price the merchant replaced.
    const last = item.lastChargeDate;
    if (last) {
      const later = (charges.get(chargeKey(item.merchant, item.accountId)) ?? []).some(
        (charge) => charge.date > last && !money(charge.amount).eq(money(item.amount)),
      );
      if (isStaleRecurringGroup({ frequency: item.frequency, lastChargeDate: last }, later, now)) continue;
    }
    await prisma.subscription.create({
      data: {
        userId,
        accountId: item.accountId,
        merchant: item.merchant,
        name: item.merchant,
        amount: item.amount,
        frequency: item.frequency,
        nextExpectedDate: item.nextExpectedDate,
        status: 'detected',
        confidence: item.confidence,
      },
    });
  }
}

async function subscriptionsCategoryId(userId: string) {
  const categories = await visibleCategories(userId);
  return categories.find((item) => item.name === 'Subscriptions')?.id ?? null;
}

/**
 * Put a subscription's own charges (same merchant, same account, same price) in its category.
 * Marked confirmed so merchant rules and AI auto-detect leave them alone; other purchases from
 * the same merchant keep their category.
 */
async function fileSubscriptionCharges(
  userId: string,
  sub: { merchant: string; accountId: string; amount: unknown },
  categoryId: string,
) {
  const key = chargeKey(sub.merchant, sub.accountId);
  const price = money(asMoney(sub.amount as never));
  const rows = await prisma.transaction.findMany({
    where: { userId, accountId: sub.accountId, transactionType: 'expense', NOT: { categoryId } },
    select: { id: true, merchant: true, accountId: true, amount: true, categorizationStatus: true },
  });
  const ids = rows
    .filter(
      (row) =>
        chargeKey(row.merchant, row.accountId) === key &&
        money(asMoney(row.amount)).eq(price) &&
        // A category the user picked by hand wins.
        row.categorizationStatus !== 'confirmed',
    )
    .map((row) => row.id);
  if (ids.length === 0) return;
  await prisma.transaction.updateMany({
    where: { id: { in: ids } },
    data: { categoryId, categorizationConfidence: 1, categorizationStatus: 'confirmed' },
  });
}

export async function confirmSubscription(userId: string, id: string) {
  const existing = await prisma.subscription.findFirst({ where: { id, userId } });
  if (!existing) return null;
  const categoryId = await subscriptionsCategoryId(userId);
  const row = await prisma.subscription.update({
    where: { id },
    data: { status: 'confirmed', categoryId: categoryId ?? existing.categoryId },
  });
  if (categoryId) await fileSubscriptionCharges(userId, row, categoryId);
  return row;
}

/** Keep confirmed subscriptions and their charges in the Subscriptions category, so Budgets matches. */
export async function syncConfirmedSubscriptionCharges(userId: string) {
  const categoryId = await subscriptionsCategoryId(userId);
  if (!categoryId) return;
  const confirmed = await prisma.subscription.findMany({
    where: { userId, status: 'confirmed' },
  });
  for (const row of confirmed) {
    if (row.categoryId !== categoryId) {
      await prisma.subscription.update({ where: { id: row.id }, data: { categoryId } });
    }
    await fileSubscriptionCharges(userId, row, categoryId);
  }
}

/** Monthly cost of confirmed subscriptions, for the Budgets page. */
export async function confirmedSubscriptionMonthly(userId: string) {
  const confirmed = await prisma.subscription.findMany({
    where: { userId, status: 'confirmed' },
    select: { amount: true, frequency: true },
  });
  return confirmed
    .reduce((sum, row) => sum.plus(monthlyEquivalent(asMoney(row.amount), row.frequency)), money(0))
    .toFixed(2);
}

/**
 * Subscriptions with their charge history checked: last charge, monthly cost, and any question
 * the page should ask (confirm, missed charge, price change, charged after cancelling).
 */
export async function listSubscriptionsWithReview(userId: string, now = new Date()) {
  const [subs, transactions] = await Promise.all([
    prisma.subscription.findMany({
      where: { userId },
      include: { category: true, account: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.transaction.findMany({
      where: { userId, transactionType: 'expense' },
      select: { merchant: true, accountId: true, amount: true, transactionDate: true },
    }),
  ]);
  const charges = chargesByMerchant(transactions);
  return subs.map((sub): typeof sub & SubscriptionAssessment => {
    const key = chargeKey(sub.merchant, sub.accountId);
    // Another subscription from the same merchant (e.g. two Apple plans) owns its own amount.
    const otherAmounts = subs
      .filter((other) => other.id !== sub.id && other.status !== 'ignored' && chargeKey(other.merchant, other.accountId) === key)
      .map((other) => money(asMoney(other.amount)))
      .filter((amount) => !amount.eq(money(asMoney(sub.amount))));
    const own = (charges.get(key) ?? []).filter(
      (charge) => !otherAmounts.some((amount) => amount.eq(money(charge.amount))),
    );
    const assessment = assessSubscription(
      {
        amount: asMoney(sub.amount),
        frequency: sub.frequency,
        status: sub.status,
        reviewedAt: sub.reviewedAt,
      },
      own,
      now,
    );
    return { ...sub, ...assessment };
  });
}

/**
 * After a price update, drop a duplicate "detected" row the new price may already have created.
 */
export async function removeDetectedDuplicates(userId: string, keep: { id: string; merchant: string; accountId: string; amount: string }) {
  const rows = await prisma.subscription.findMany({
    where: { userId, accountId: keep.accountId, status: 'detected', id: { not: keep.id } },
  });
  const key = chargeKey(keep.merchant, keep.accountId);
  const dupes = rows.filter(
    (row) => chargeKey(row.merchant, row.accountId) === key && money(asMoney(row.amount)).eq(money(keep.amount)),
  );
  if (dupes.length > 0) {
    await prisma.subscription.deleteMany({ where: { id: { in: dupes.map((row) => row.id) } } });
  }
}
