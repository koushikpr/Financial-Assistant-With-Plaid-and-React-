import type { CategorizationResult, CategorizationStatus } from '../types.js';

export interface MerchantRule {
  id: string;
  merchantPattern: string;
  normalizedMerchant: string;
  categoryId: string;
  categoryName?: string;
  confidence: number;
  source: string;
}

export interface CategoryHint {
  id: string;
  name: string;
}

const HIGH = 0.85;
const MEDIUM = 0.5;

export function normalizeMerchant(value: string): string {
  return value
    .toLowerCase()
    .replace(/#\d+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(inc|llc|ltd|pos|store|shop)\b/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchUserRule(
  merchant: string,
  rules: MerchantRule[],
): MerchantRule | null {
  const normalized = normalizeMerchant(merchant);
  const exact = rules.find((rule) => rule.normalizedMerchant === normalized);
  if (exact) return exact;
  return (
    rules.find((rule) => {
      const pattern = normalizeMerchant(rule.merchantPattern);
      return pattern.length > 2 && (normalized.includes(pattern) || pattern.includes(normalized));
    }) ?? null
  );
}

const DETERMINISTIC_HINTS: Array<{ tokens: string[]; categoryName: string; confidence: number }> = [
  { tokens: ['payroll', 'direct dep', 'direct deposit', 'dir dep', 'salary', 'paycheck', 'adp', 'gusto', 'paychex'], categoryName: 'Income', confidence: 0.92 },
  {
    tokens: ['cybrid xpat', 'cybrid-xpat', 'cybrid', 'xpat'],
    categoryName: 'Money sent to India',
    confidence: 0.96,
  },
  {
    tokens: ['uber eats', 'ubereats', 'doordash', 'grubhub', 'postmates', 'seamless'],
    categoryName: 'Dining',
    confidence: 0.93,
  },
  {
    tokens: [
      'chipotle',
      'mcdonald',
      'starbucks',
      'dunkin',
      'panera',
      'chick fil',
      'wendy',
      'taco bell',
      'burger king',
      'subway',
      'pizza',
      'sushi',
      'restaurant',
      'cafe',
      'diner',
      'bistro',
      'bar and grill',
    ],
    categoryName: 'Dining',
    confidence: 0.9,
  },
  {
    tokens: [
      'whole foods',
      'trader joe',
      'kroger',
      'aldi',
      'publix',
      'safeway',
      'wegmans',
      'heb',
      'meijer',
      'food lion',
      'albertsons',
      'costco',
      'lidl',
      'grocery',
      'supermarket',
      'supermer',
      'instacart',
      'fresh market',
    ],
    categoryName: 'Groceries',
    confidence: 0.9,
  },
  {
    tokens: ['walmart', 'amazon', 'target', 'best buy', 'ikea', 'etsy', 'ebay', 'nordstrom', 'macys', 'tj maxx', 'marshalls'],
    categoryName: 'Amazon / Shopping',
    confidence: 0.9,
  },
  {
    tokens: ['lyft', 'metro', 'parking', 'ezpass', 'toll', 'shell', 'exxon', 'chevron', 'sunoco'],
    categoryName: 'Transportation',
    confidence: 0.9,
  },
  { tokens: ['uber'], categoryName: 'Transportation', confidence: 0.9 },
  {
    tokens: ['netflix', 'spotify', 'hulu', 'apple com bill', 'electric', 'water bill', 'comcast', 'verizon'],
    categoryName: 'Bills & Utilities',
    confidence: 0.88,
  },
  { tokens: ['pharmacy', 'cvs', 'walgreens', 'hospital'], categoryName: 'Healthcare', confidence: 0.86 },
];

function resolveHintCategory(name: string, categories: CategoryHint[]): CategoryHint | undefined {
  const exact = categories.find((item) => item.name === name);
  if (exact) return exact;
  if (name === 'Dining') return categories.find((item) => item.name === 'Food' || item.name === 'Food & drink');
  if (name === 'Amazon / Shopping') return categories.find((item) => item.name === 'Shopping');
  return undefined;
}

export function applyDeterministicHints(
  merchant: string,
  description: string | null,
  categories: CategoryHint[],
): CategorizationResult | null {
  const haystack = normalizeMerchant(`${merchant} ${description ?? ''}`);
  const ranked = DETERMINISTIC_HINTS.flatMap((hint) =>
    hint.tokens.map((token) => ({ token: normalizeMerchant(token), hint })),
  ).sort((a, b) => b.token.length - a.token.length);

  for (const { token, hint } of ranked) {
    if (!token || !haystack.includes(token)) continue;
    const category = resolveHintCategory(hint.categoryName, categories);
    if (!category) continue;
    return {
      categoryId: category.id,
      categoryName: category.name,
      confidence: hint.confidence,
      status: statusFromConfidence(hint.confidence),
      reason: `Merchant catalog matched "${category.name}".`,
    };
  }
  return null;
}

export function statusFromConfidence(confidence: number, threshold = MEDIUM): CategorizationStatus {
  if (confidence >= HIGH) return 'auto';
  if (confidence >= threshold) return 'needs_review';
  return 'needs_clarification';
}

export function categorizeTransaction(input: {
  merchant: string;
  description?: string | null;
  rules: MerchantRule[];
  categories: CategoryHint[];
  aiGuess?: { categoryId: string; categoryName: string; confidence: number } | null;
  threshold?: number;
}): CategorizationResult {
  const threshold = input.threshold ?? MEDIUM;
  const userRule = matchUserRule(input.merchant, input.rules);
  if (userRule) {
    return {
      categoryId: userRule.categoryId,
      categoryName: userRule.categoryName ?? null,
      confidence: Math.max(userRule.confidence, 0.95),
      status: 'auto',
      reason: 'Matched a user-confirmed merchant mapping.',
    };
  }

  const deterministic = applyDeterministicHints(
    input.merchant,
    input.description ?? null,
    input.categories,
  );
  if (deterministic && deterministic.confidence >= HIGH) {
    return { ...deterministic, status: 'auto' };
  }

  if (input.aiGuess && input.aiGuess.confidence >= threshold) {
    return {
      categoryId: input.aiGuess.categoryId,
      categoryName: input.aiGuess.categoryName,
      confidence: input.aiGuess.confidence,
      status: statusFromConfidence(input.aiGuess.confidence, threshold),
      reason: 'Model classification for an ambiguous merchant.',
    };
  }

  if (deterministic) {
    return deterministic;
  }

  return {
    categoryId: null,
    categoryName: null,
    confidence: input.aiGuess?.confidence ?? 0.2,
    status: 'needs_clarification',
    reason: 'Confidence is below the review threshold.',
  };
}

export function clarificationPrompt(input: {
  amount: string;
  merchant: string;
  dateLabel: string;
}): string {
  return `I found a $${input.amount} transaction at ${input.merchant} on ${input.dateLabel}. What was this for?`;
}
