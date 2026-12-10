import { monthLabel, normalizeMerchant } from '@finance-os/shared';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { audit } from '../lib/audit.js';
import { allVisibleCategories, visibleCategories } from './categories.js';
import { learnMerchantRule } from './categorize.js';
import { currentMonth } from './analytics.js';
import { confirmSubscription, syncConfirmedSubscriptionCharges } from './subscriptions.js';

/**
 * Changes the assistant may propose. They are never run by the model: the user reviews each one
 * as a card in the chat and presses Apply, which re-validates and runs it here.
 */
const monthSchema = z.string().regex(/^\d{4}-\d{2}$/);
const amountSchema = z.coerce.number().min(0).max(1_000_000);

export const assistantActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('create_category'),
    name: z.string().trim().min(1).max(80),
    monthlyBudget: amountSchema.optional(),
    month: monthSchema.optional(),
  }),
  z.object({
    type: z.literal('set_budget'),
    category: z.string().trim().min(1).max(80),
    amount: amountSchema,
    month: monthSchema.optional(),
  }),
  z.object({
    type: z.literal('recategorize_merchant'),
    merchant: z.string().trim().min(2).max(120),
    category: z.string().trim().min(1).max(80),
    rememberForFuture: z.boolean().default(true),
  }),
  z.object({
    type: z.literal('update_subscription'),
    subscription: z.string().trim().min(1).max(120),
    status: z.enum(['confirmed', 'cancelled', 'ignored']),
  }),
]);

export type AssistantAction = z.infer<typeof assistantActionSchema>;

export interface ProposedAction {
  action: AssistantAction;
  /** One-line, human description shown on the card. */
  summary: string;
  /** Extra context, e.g. how many transactions would move. */
  detail?: string;
  /** Set when the proposal cannot run as written (unknown category, no matches). */
  problem?: string;
}

const usd = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

async function findCategory(userId: string, name: string) {
  const all = await visibleCategories(userId);
  const wanted = name.trim().toLowerCase();
  return all.find((item) => item.name.toLowerCase() === wanted) ?? null;
}

function merchantFilter(userId: string, merchant: string) {
  return {
    userId,
    merchant: { contains: merchant.trim(), mode: 'insensitive' as const },
    transactionType: { in: ['expense' as const, 'refund' as const] },
  };
}

async function findSubscription(userId: string, text: string) {
  const subs = await prisma.subscription.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' } });
  const wanted = text.trim().toLowerCase();
  return (
    subs.find((sub) => sub.name.toLowerCase() === wanted || sub.merchant.toLowerCase() === wanted) ??
    subs.find((sub) => sub.name.toLowerCase().includes(wanted) || sub.merchant.toLowerCase().includes(wanted)) ??
    null
  );
}

/**
 * Build the card for a proposed change, checking it against current data.
 *
 * @param pendingCategories - Lower-cased names of categories proposed earlier in the same reply
 */
export async function describeAction(
  userId: string,
  action: AssistantAction,
  pendingCategories: ReadonlySet<string> = new Set(),
): Promise<ProposedAction> {
  const month = monthLabel(('month' in action && action.month) || currentMonth());
  const missingCategory = async (name: string) =>
    (await findCategory(userId, name)) || pendingCategories.has(name.trim().toLowerCase())
      ? undefined
      : `There is no "${name}" category yet.`;
  switch (action.type) {
    case 'create_category': {
      const existing = await findCategory(userId, action.name);
      const budget = action.monthlyBudget ? ` with a ${usd(action.monthlyBudget)} budget for ${month}` : '';
      return {
        action,
        summary: `Create category "${action.name}"${budget}`,
        problem: existing ? `"${existing.name}" already exists.` : undefined,
      };
    }
    case 'set_budget': {
      const category = await findCategory(userId, action.category);
      const current = category
        ? await prisma.budget.findFirst({ where: { userId, categoryId: category.id, month } })
        : null;
      return {
        action,
        summary:
          action.amount === 0
            ? `Remove the ${action.category} budget for ${month}`
            : `Set ${action.category} budget to ${usd(action.amount)} for ${month}`,
        detail: current ? `Currently ${usd(Number(current.limitAmount))}.` : 'No budget set yet.',
        problem: await missingCategory(action.category),
      };
    }
    case 'recategorize_merchant': {
      const where = merchantFilter(userId, action.merchant);
      const count = await prisma.transaction.count({ where });
      const problem = await missingCategory(action.category);
      return {
        action,
        summary: `Move "${action.merchant}" transactions to ${action.category}`,
        detail: `${count} transaction${count === 1 ? '' : 's'} match${count === 1 ? 'es' : ''}${
          action.rememberForFuture ? '; future ones will follow' : ''
        }.`,
        problem:
          problem ??
          (count === 0
            ? `No transactions match "${action.merchant}" yet${action.rememberForFuture ? '; future ones will still be filed' : ''}.`
            : undefined),
      };
    }
    case 'update_subscription': {
      const sub = await findSubscription(userId, action.subscription);
      const verb = { confirmed: 'Confirm', cancelled: 'Mark cancelled', ignored: 'Mark not a subscription' }[action.status];
      return {
        action,
        summary: `${verb}: ${sub?.name ?? action.subscription}`,
        detail: sub ? `${usd(Number(sub.amount))} ${sub.frequency} · currently ${sub.status}.` : undefined,
        problem: sub ? undefined : `No subscription matches "${action.subscription}".`,
      };
    }
  }
}

/** Run a change the user approved. Throws with a readable message when it cannot run. */
export async function applyAssistantAction(userId: string, action: AssistantAction): Promise<string> {
  const month = ('month' in action && action.month) || currentMonth();
  switch (action.type) {
    case 'create_category': {
      const all = await allVisibleCategories(userId);
      const same = all.filter((item) => item.name.toLowerCase() === action.name.toLowerCase());
      if (same.some((item) => !item.isArchived)) throw new Error(`"${action.name}" already exists.`);
      const archived = same.find((item) => item.userId === userId);
      const category = archived
        ? await prisma.category.update({ where: { id: archived.id }, data: { isArchived: false } })
        : await prisma.category.create({ data: { userId, name: action.name } });
      await audit({ userId, eventType: 'category.create', entityType: 'category', entityId: category.id, metadata: { via: 'assistant' } });
      if (action.monthlyBudget && action.monthlyBudget > 0) {
        await applyAssistantAction(userId, { type: 'set_budget', category: category.name, amount: action.monthlyBudget, month });
        return `Created ${category.name} with a ${usd(action.monthlyBudget)} budget.`;
      }
      return `Created ${category.name}.`;
    }
    case 'set_budget': {
      const category = await findCategory(userId, action.category);
      if (!category) throw new Error(`There is no "${action.category}" category.`);
      if (action.amount === 0) {
        await prisma.budget.deleteMany({ where: { userId, categoryId: category.id, month } });
        return `Removed the ${category.name} budget for ${month}.`;
      }
      const row = await prisma.budget.upsert({
        where: { userId_categoryId_month: { userId, categoryId: category.id, month } },
        update: { limitAmount: action.amount },
        create: { userId, categoryId: category.id, month, limitAmount: action.amount, alertThreshold: 0.8 },
      });
      await audit({ userId, eventType: 'budget.upsert', entityType: 'budget', entityId: row.id, metadata: { via: 'assistant' } });
      return `${category.name} budget is ${usd(action.amount)} for ${month}.`;
    }
    case 'recategorize_merchant': {
      const category = await findCategory(userId, action.category);
      if (!category) throw new Error(`There is no "${action.category}" category.`);
      const result = await prisma.transaction.updateMany({
        where: merchantFilter(userId, action.merchant),
        data: { categoryId: category.id, categorizationConfidence: 1, categorizationStatus: 'confirmed' },
      });
      if (action.rememberForFuture && normalizeMerchant(action.merchant)) {
        await learnMerchantRule({ userId, merchant: action.merchant, categoryId: category.id });
      }
      await audit({
        userId,
        eventType: 'transaction.bulk_recategorize',
        entityType: 'category',
        entityId: category.id,
        metadata: { via: 'assistant', merchant: action.merchant, count: result.count },
      });
      return `Moved ${result.count} transaction${result.count === 1 ? '' : 's'} to ${category.name}.`;
    }
    case 'update_subscription': {
      const sub = await findSubscription(userId, action.subscription);
      if (!sub) throw new Error(`No subscription matches "${action.subscription}".`);
      if (action.status === 'confirmed') {
        await confirmSubscription(userId, sub.id);
        await syncConfirmedSubscriptionCharges(userId);
      } else {
        await prisma.subscription.update({
          where: { id: sub.id },
          data: { status: action.status, reviewedAt: new Date() },
        });
      }
      return `${sub.name} is now ${action.status === 'ignored' ? 'not a subscription' : action.status}.`;
    }
  }
}
