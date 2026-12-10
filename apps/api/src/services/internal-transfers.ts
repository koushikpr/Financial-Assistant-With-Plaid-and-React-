import { CREDIT_CARD_PAYMENT_CATEGORY, isCreditCardPayment, matchInternalBankTransfers } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { asMoney } from '../lib/serialize.js';
import { visibleCategories } from './categories.js';

/**
 * Mark credit card payments (bank-side "CRCARDPMT", "E-PAYMENT", card-side "Payment Thank You")
 * as transfers in the Credit Card Payment category, so they count as neither spending nor income.
 * Rows the user categorized by hand are left alone.
 */
export async function applyCreditCardPayments(userId: string) {
  const categories = await visibleCategories(userId);
  const categoryId = categories.find((item) => item.name === CREDIT_CARD_PAYMENT_CATEGORY)?.id;
  if (!categoryId) return 0;
  const rows = await prisma.transaction.findMany({
    where: {
      userId,
      categorizationStatus: { not: 'confirmed' },
      OR: [{ transactionType: { not: 'transfer' } }, { categoryId: { not: categoryId } }, { categoryId: null }],
    },
    select: { id: true, merchant: true, description: true },
  });
  const ids = rows.filter((row) => isCreditCardPayment(row.merchant, row.description)).map((row) => row.id);
  if (ids.length === 0) return 0;
  await prisma.transaction.updateMany({
    where: { id: { in: ids }, userId },
    data: {
      transactionType: 'transfer',
      categoryId,
      categorizationConfidence: 1,
      categorizationStatus: 'confirmed',
      excludeFromTax: true,
    },
  });
  return ids.length;
}

export async function applyInternalTransferMatches(userId: string) {
  await applyCreditCardPayments(userId);
  const rows = await prisma.transaction.findMany({
    where: { userId },
    include: {
      account: { include: { institution: true } },
      category: { select: { name: true } },
    },
  });
  const matches = matchInternalBankTransfers(
    rows.map((row) => ({
      id: row.id,
      amount: asMoney(row.amount),
      date: row.transactionDate,
      transactionType: row.transactionType,
      accountName: row.account.name,
      institutionName: row.account.institution?.name,
      categoryName: row.category?.name,
    })),
  );
  const ids = [...new Set(matches.flatMap((item) => [item.outId, item.inId]))];
  if (ids.length) {
    await prisma.transaction.updateMany({
      where: { id: { in: ids }, userId },
      data: { transactionType: 'transfer', excludeFromTax: true },
    });
  }
  return matches;
}
