import {
  categorizeTransaction,
  clarificationPrompt,
  moneyString,
  normalizeMerchant,
  statusFromConfidence,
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

export type AutoCategorizeResult = {
  /** Uncategorized transactions that were eligible for AI. */
  eligible: number;
  /** Transactions that received a category. */
  categorized: number;
  /** Transactions where the model was unsure, so they stay uncategorized. */
  lowConfidence: number;
  /** Transactions whose merchant could not be classified because the model call failed. */
  failed: number;
  /** Transactions left for the next run because of the per-run merchant cap. */
  remaining: number;
};

const AI_BATCH_MERCHANTS = 60;
const AI_CONCURRENCY = 4;

export async function autoCategorizeWithAi(userId: string): Promise<AutoCategorizeResult> {
  const [user, rules, categories, rows] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId } }),
    prisma.merchantRule.findMany({ where: { userId }, include: { category: true } }),
    visibleCategories(userId),
    prisma.transaction.findMany({
      where: { userId, categoryId: null, categorizationStatus: { not: 'confirmed' } },
      select: { id: true, merchant: true, description: true },
    }),
  ]);
  const threshold = Number(user.categorizationThreshold);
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

  const groups = new Map<string, { merchant: string; description: string | null; ids: string[] }>();
  let eligible = 0;
  for (const row of rows) {
    // Rules and built-in hints already own anything they can resolve; leave those to them.
    const ruled = categorizeTransaction({
      merchant: row.merchant,
      description: row.description,
      rules: mappedRules,
      categories: mappedCategories,
    });
    if (ruled.categoryId) continue;
    eligible += 1;
    const key = normalizeMerchant(row.merchant);
    const group = groups.get(key);
    if (group) group.ids.push(row.id);
    else groups.set(key, { merchant: row.merchant, description: row.description, ids: [row.id] });
  }

  const all = [...groups.values()];
  const batch = all.slice(0, AI_BATCH_MERCHANTS);
  const result: AutoCategorizeResult = {
    eligible,
    categorized: 0,
    lowConfidence: 0,
    failed: 0,
    remaining: all.slice(AI_BATCH_MERCHANTS).reduce((sum, group) => sum + group.ids.length, 0),
  };

  let next = 0;
  async function worker() {
    while (next < batch.length) {
      const group = batch[next++]!;
      let guess: Awaited<ReturnType<typeof aiProvider.categorize>> = null;
      try {
        guess = await aiProvider.categorize({
          merchant: group.merchant,
          description: group.description,
          categories: mappedCategories,
        });
      } catch {
        result.failed += group.ids.length;
        continue;
      }
      if (guess?.fallback) {
        result.failed += group.ids.length;
      } else if (!guess || guess.confidence < threshold) {
        result.lowConfidence += group.ids.length;
      } else {
        const updated = await prisma.transaction.updateMany({
          where: { id: { in: group.ids }, userId, categorizationStatus: { not: 'confirmed' } },
          data: {
            categoryId: guess.categoryId,
            categorizationConfidence: guess.confidence,
            categorizationStatus: statusFromConfidence(guess.confidence, threshold),
          },
        });
        result.categorized += updated.count;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(AI_CONCURRENCY, batch.length) }, worker));
  return result;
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
