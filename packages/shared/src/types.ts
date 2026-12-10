export const ACCOUNT_TYPES = ['checking', 'savings', 'credit', 'other'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const CONNECTION_STATUSES = ['manual', 'connected', 'disconnected', 'error'] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export const TRANSACTION_TYPES = ['expense', 'income', 'transfer', 'refund'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const TRANSACTION_SOURCES = ['manual', 'csv', 'bank'] as const;
export type TransactionSource = (typeof TRANSACTION_SOURCES)[number];

export const CATEGORIZATION_STATUSES = [
  'unreviewed',
  'auto',
  'needs_review',
  'needs_clarification',
  'confirmed',
] as const;
export type CategorizationStatus = (typeof CATEGORIZATION_STATUSES)[number];

export const BUDGET_STATUSES = ['healthy', 'watch', 'near_limit', 'over'] as const;
export type BudgetStatus = (typeof BUDGET_STATUSES)[number];

export const GOAL_PRIORITIES = ['low', 'medium', 'high'] as const;
export type GoalPriority = (typeof GOAL_PRIORITIES)[number];

export const GOAL_STATUSES = ['active', 'paused', 'completed', 'archived'] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export const ALLOCATION_STATUSES = ['preview', 'accepted', 'cancelled'] as const;
export type AllocationStatus = (typeof ALLOCATION_STATUSES)[number];

export const WISHLIST_STATUSES = ['planned', 'purchased', 'dropped'] as const;
export type WishlistStatus = (typeof WISHLIST_STATUSES)[number];

export const SUBSCRIPTION_STATUSES = ['detected', 'confirmed', 'ignored', 'cancelled'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const SUBSCRIPTION_FREQUENCIES = ['weekly', 'monthly', 'yearly', 'unknown'] as const;
export type SubscriptionFrequency = (typeof SUBSCRIPTION_FREQUENCIES)[number];

export const TRANSFER_TYPES = ['india', 'internal', 'other'] as const;
export type TransferType = (typeof TRANSFER_TYPES)[number];

export const DEFAULT_CATEGORY_NAMES = [
  'Groceries',
  'Bills & Utilities',
  'Subscriptions',
  'Rent',
  'Amazon / Shopping',
  'Money sent to India',
  'Dining',
  'Transportation',
  'Entertainment',
  'Healthcare',
  'Income',
  'Income / withheld',
  'Other',
  'Credit Card Payment',
] as const;

export const WISHLIST_CATEGORIES = [
  'House',
  'Personal',
  'Hobby',
  'Travel',
  'Electronics',
  'Other',
] as const;

export interface CategorizationResult {
  categoryId: string | null;
  categoryName: string | null;
  confidence: number;
  status: CategorizationStatus;
  reason: string;
}

export interface BudgetSnapshot {
  categoryId: string;
  categoryName: string;
  month: string;
  limitAmount: string;
  spent: string;
  remaining: string;
  percentUsed: number;
  projectedMonthEnd: string;
  status: BudgetStatus;
}

export interface BudgetMonthReview {
  surplus: string;
  excess: string;
  net: string;
  status: 'surplus' | 'excess' | 'even';
  setCount: number;
}

export interface AllocationProposal {
  amount: string;
  destinationType: 'savings_goal' | 'account' | 'wishlist' | 'unallocated' | 'custom';
  destinationReferenceId: string | null;
  destinationName: string;
  reason: string;
  impact: string;
}

export interface AllocationPreview {
  month: string;
  income: string;
  requiredSpending: string;
  plannedSavings: string;
  surplus: string;
  proposals: AllocationProposal[];
}

export interface AffordabilityResult {
  affordable: boolean;
  itemName: string;
  price: string;
  availableAfterPurchase: string;
  daysBehindSchedule: number | null;
  impact: string;
  explanation: string;
  estimatesLabeled: true;
}

export interface TransferTotals {
  count: number;
  usdAmount: string;
  inrAmount: string;
  fees: string;
}

export interface Recommendation {
  id: string;
  title: string;
  why: string;
  amount: string;
  impact: string;
  action: string;
  kind: 'allocation' | 'budget' | 'wishlist' | 'subscription' | 'clarification';
}

export interface NetWorthSnapshot {
  assets: string;
  liabilities: string;
  netWorth: string;
}

export interface EmergencyFundSnapshot {
  name: string;
  allocated: string;
  target: string;
  percent: number;
  remaining: string;
}

export interface WishlistCoverage {
  itemId: string;
  itemName: string;
  price: string;
  funded: string;
  percent: number;
  buyable: boolean;
  label: string;
}

export interface AccountWidget {
  id: string;
  name: string;
  type: AccountType;
  institutionName: string | null;
  available: string;
  current: string;
  isLiability: boolean;
  labeledItem: WishlistCoverage | null;
  coverages: WishlistCoverage[];
}

export interface PeriodDelta {
  current: string;
  previous: string;
  change: string;
  percentChange: number | null;
}

export interface WidgetSnapshot {
  netWorth: string;
  emergencyLabel: string;
  topBudgetLabel: string;
  topWishlistLabel: string;
  recommendationTitle: string;
}
