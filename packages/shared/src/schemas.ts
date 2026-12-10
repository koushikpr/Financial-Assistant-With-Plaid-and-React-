import { z } from 'zod';
import {
  ACCOUNT_TYPES,
  CONNECTION_STATUSES,
  GOAL_PRIORITIES,
  GOAL_STATUSES,
  SUBSCRIPTION_FREQUENCIES,
  SUBSCRIPTION_STATUSES,
  TRANSACTION_SOURCES,
  TRANSACTION_TYPES,
  TRANSFER_TYPES,
  WISHLIST_CATEGORIES,
  WISHLIST_STATUSES,
} from './types.js';

export const moneySchema = z
  .string()
  .regex(/^-?\d+(\.\d{1,4})?$/, 'Amount must be a decimal string')
  .or(z.number().finite().transform((value) => value.toFixed(2)));

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(80),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const accountWriteSchema = z.object({
  name: z.string().min(1).max(80),
  institutionName: z.string().min(1).max(80).optional(),
  type: z.enum(ACCOUNT_TYPES),
  currency: z.string().length(3).default('USD'),
  currentBalance: moneySchema,
  availableBalance: moneySchema.optional(),
  connectionStatus: z.enum(CONNECTION_STATUSES).optional(),
});

export const transactionWriteSchema = z.object({
  accountId: z.string().uuid(),
  merchant: z.string().min(1).max(160),
  description: z.string().max(240).optional(),
  amount: moneySchema,
  currency: z.string().length(3).default('USD'),
  transactionDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
  transactionType: z.enum(TRANSACTION_TYPES),
  categoryId: z.string().uuid().nullable().optional(),
  notes: z.string().max(500).optional(),
  excludeFromTax: z.boolean().optional(),
  taxWithheld: z.boolean().optional(),
  source: z.enum(TRANSACTION_SOURCES).optional(),
});

export const categoryWriteSchema = z.object({
  name: z.string().min(1).max(80),
  parentId: z.string().uuid().nullable().optional(),
  icon: z.string().max(40).optional(),
  isArchived: z.boolean().optional(),
  reassignToId: z.string().uuid().optional(),
});

export const budgetWriteSchema = z.object({
  categoryId: z.string().uuid(),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  limitAmount: moneySchema,
  alertThreshold: z.number().min(0.1).max(1).optional(),
});

export const savingsGoalWriteSchema = z.object({
  name: z.string().min(1).max(80),
  targetAmount: moneySchema,
  currentAmount: moneySchema.optional(),
  targetDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).nullable().optional(),
  priority: z.enum(GOAL_PRIORITIES),
  monthlyTarget: moneySchema.nullable().optional(),
  status: z.enum(GOAL_STATUSES).optional(),
});

export const allocationAcceptSchema = z.object({
  amount: moneySchema,
  sourceType: z.string().min(1),
  sourceReferenceId: z.string().uuid().nullable().optional(),
  destinationType: z.string().min(1),
  destinationReferenceId: z.string().uuid().nullable().optional(),
  reason: z.string().min(1).max(400),
});

export const wishlistWriteSchema = z.object({
  name: z.string().min(1).max(120),
  price: moneySchema,
  currency: z.string().length(3).default('USD'),
  category: z.enum(WISHLIST_CATEGORIES).or(z.string().min(1)),
  priority: z.enum(GOAL_PRIORITIES),
  desiredDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).nullable().optional(),
  notes: z.string().max(500).optional(),
  status: z.enum(WISHLIST_STATUSES).optional(),
});

export const subscriptionPatchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  amount: moneySchema.optional(),
  frequency: z.enum(SUBSCRIPTION_FREQUENCIES).optional(),
  nextExpectedDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)).nullable().optional(),
  categoryId: z.string().uuid().optional(),
  status: z.enum(SUBSCRIPTION_STATUSES).optional(),
  /** Record that the user answered the page's question about this subscription. */
  reviewed: z.boolean().optional(),
});

export const transferWriteSchema = z.object({
  accountId: z.string().uuid(),
  transferType: z.enum(TRANSFER_TYPES).default('india'),
  amount: moneySchema,
  currency: z.string().length(3).default('USD'),
  destinationCurrency: z.string().length(3).optional(),
  exchangeRate: moneySchema.optional(),
  destinationAmount: moneySchema.optional(),
  fee: moneySchema.optional(),
  provider: z.string().max(80).optional(),
  transferDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/)),
  notes: z.string().max(500).optional(),
});

export const settingsWriteSchema = z.object({
  rentAmount: moneySchema.optional(),
  displayName: z.string().min(1).max(80).optional(),
  categorizationThreshold: z.number().min(0.1).max(1).optional(),
  taxState: z.string().length(2).optional().or(z.literal('')),
  taxStateRate: z.number().min(0).max(20).optional().nullable(),
});

export const aiChatSchema = z.object({
  message: z.string().min(1).max(2000),
  conversationId: z.string().uuid().optional(),
});

export const confirmCategorySchema = z.object({
  categoryId: z.string().uuid(),
});
