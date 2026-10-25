import { detectSubscriptions, normalizeMerchant } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { asMoney } from '../lib/serialize.js';
import { visibleCategories } from './categories.js';
import { learnMerchantRule } from './categorize.js';

export async function refreshDetectedSubscriptions(userId: string) {
  const transactions = await prisma.transaction.findMany({
    where: { userId, transactionType: 'expense' },
  });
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

async function billsCategoryId(userId: string) {
  const categories = await visibleCategories(userId);
  return categories.find((item) => item.name === 'Bills & Utilities')?.id ?? null;
}

async function recategorizeMerchantAsBills(userId: string, merchant: string, categoryId: string) {
  await learnMerchantRule({ userId, merchant, categoryId });
  const needle = normalizeMerchant(merchant);
  const rows = await prisma.transaction.findMany({
    where: { userId, categorizationStatus: { not: 'confirmed' } },
    select: { id: true, merchant: true, categoryId: true },
  });
  for (const row of rows) {
    const normalized = normalizeMerchant(row.merchant);
    if (!normalized.includes(needle) && !needle.includes(normalized)) continue;
    if (row.categoryId === categoryId) continue;
    await prisma.transaction.update({
      where: { id: row.id },
      data: {
        categoryId,
        categorizationConfidence: 1,
        categorizationStatus: 'auto',
      },
    });
  }
}

export async function confirmSubscriptionAsBill(userId: string, id: string) {
  const existing = await prisma.subscription.findFirst({ where: { id, userId } });
  if (!existing) return null;
  const categoryId = await billsCategoryId(userId);
  const row = await prisma.subscription.update({
    where: { id },
    data: { status: 'confirmed', categoryId: categoryId ?? existing.categoryId },
  });
  if (categoryId) await recategorizeMerchantAsBills(userId, row.merchant, categoryId);
  return row;
}

export async function applyConfirmedSubscriptionsToBills(userId: string) {
  const categoryId = await billsCategoryId(userId);
  if (!categoryId) return;
  const confirmed = await prisma.subscription.findMany({
    where: { userId, status: 'confirmed' },
  });
  for (const row of confirmed) {
    if (row.categoryId !== categoryId) {
      await prisma.subscription.update({ where: { id: row.id }, data: { categoryId } });
    }
    await recategorizeMerchantAsBills(userId, row.merchant, categoryId);
  }
}
