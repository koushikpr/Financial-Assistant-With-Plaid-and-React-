import {
  categorizeTransaction,
  clarificationPrompt,
  moneyString,
  normalizeMerchant,
} from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { aiProvider } from '../providers/ai.js';
import { visibleCategories } from './categories.js';
import { asMoney } from '../lib/serialize.js';

export async function categorizeAndApply(input: {
  userId: string;
  transactionId: string;
  merchant: string;
  description?: string | null;
  amount: string;
  date: Date;
}) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: input.userId } });
  const threshold = Number(user.categorizationThreshold);
  const [rules, categories] = await Promise.all([
    prisma.merchantRule.findMany({ where: { userId: input.userId }, include: { category: true } }),
    visibleCategories(input.userId),
  ]);
  const aiGuess = await aiProvider.categorize({
    merchant: input.merchant,
    description: input.description,
    categories: categories.map((item) => ({ id: item.id, name: item.name })),
  });
  const result = categorizeTransaction({
    merchant: input.merchant,
    description: input.description,
    threshold,
    rules: rules.map((rule) => ({
      id: rule.id,
      merchantPattern: rule.merchantPattern,
      normalizedMerchant: rule.normalizedMerchant,
      categoryId: rule.categoryId,
      categoryName: rule.category.name,
      confidence: Number(rule.confidence),
      source: rule.source,
    })),
    categories: categories.map((item) => ({ id: item.id, name: item.name })),
    aiGuess,
  });

  await prisma.transaction.update({
    where: { id: input.transactionId },
    data: {
      categoryId: result.categoryId,
      categorizationConfidence: result.confidence,
      categorizationStatus: result.status,
    },
  });

  if (result.status === 'needs_clarification') {
    await prisma.notification.create({
      data: {
        userId: input.userId,
        type: 'clarification',
        title: 'Uncertain transaction',
        body: clarificationPrompt({
          amount: moneyString(input.amount),
          merchant: input.merchant,
          dateLabel: input.date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }),
        }),
        severity: 'info',
      },
    });
  }

  return result;
}

export async function recategorizeUnconfirmed(userId: string) {
  const [rules, categories, rows] = await Promise.all([
    prisma.merchantRule.findMany({ where: { userId }, include: { category: true } }),
    visibleCategories(userId),
    prisma.transaction.findMany({
      where: { userId, categorizationStatus: { not: 'confirmed' } },
      select: { id: true, merchant: true, description: true, categoryId: true },
    }),
  ]);
  const mappedRules = rules.map((rule) => ({
    id: rule.id,
    merchantPattern: rule.merchantPattern,
    normalizedMerchant: rule.normalizedMerchant,
    categoryId: rule.categoryId,
    categoryName: rule.category.name,
    confidence: Number(rule.confidence),
    source: rule.source,
  }));
  const mappedCategories = categories.map((item) => ({ id: item.id, name: item.name }));
  let updated = 0;
  for (const row of rows) {
    const result = categorizeTransaction({
      merchant: row.merchant,
      description: row.description,
      rules: mappedRules,
      categories: mappedCategories,
    });
    if (!result.categoryId || result.categoryId === row.categoryId) continue;
    await prisma.transaction.update({
      where: { id: row.id },
      data: {
        categoryId: result.categoryId,
        categorizationConfidence: result.confidence,
        categorizationStatus: result.status,
      },
    });
    updated += 1;
  }
  return updated;
}

export async function learnMerchantRule(input: {
  userId: string;
  merchant: string;
  categoryId: string;
}) {
  const normalized = normalizeMerchant(input.merchant);
  const existing = await prisma.merchantRule.findFirst({
    where: { userId: input.userId, normalizedMerchant: normalized },
  });
  if (existing) {
    return prisma.merchantRule.update({
      where: { id: existing.id },
      data: { categoryId: input.categoryId, confidence: 1, source: 'user' },
    });
  }
  return prisma.merchantRule.create({
    data: {
      userId: input.userId,
      merchantPattern: input.merchant,
      normalizedMerchant: normalized,
      categoryId: input.categoryId,
      confidence: 1,
      source: 'user',
    },
  });
}

export { asMoney };
