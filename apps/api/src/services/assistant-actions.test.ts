import { describe, expect, it } from 'vitest';
import { assistantActionSchema } from './assistant-actions.js';

describe('assistantActionSchema', () => {
  it('accepts a category with a budget and coerces the amount', () => {
    expect(assistantActionSchema.parse({ type: 'create_category', name: ' Pets ', monthlyBudget: '100' })).toEqual({
      type: 'create_category',
      name: 'Pets',
      monthlyBudget: 100,
    });
  });

  it('defaults recategorize to remembering the merchant', () => {
    const action = assistantActionSchema.parse({ type: 'recategorize_merchant', merchant: 'Shell', category: 'Car Expenses' });
    expect(action).toMatchObject({ rememberForFuture: true });
  });

  it('rejects unknown action types, bad months and negative budgets', () => {
    expect(assistantActionSchema.safeParse({ type: 'delete_everything' }).success).toBe(false);
    expect(assistantActionSchema.safeParse({ type: 'set_budget', category: 'Dining', amount: 50, month: 'May' }).success).toBe(false);
    expect(assistantActionSchema.safeParse({ type: 'set_budget', category: 'Dining', amount: -5 }).success).toBe(false);
  });

  it('only allows the three subscription statuses', () => {
    expect(assistantActionSchema.safeParse({ type: 'update_subscription', subscription: 'Cursor', status: 'detected' }).success).toBe(false);
    expect(assistantActionSchema.safeParse({ type: 'update_subscription', subscription: 'Cursor', status: 'cancelled' }).success).toBe(true);
  });

  it('refuses a one-letter merchant so a recategorize cannot sweep everything', () => {
    expect(assistantActionSchema.safeParse({ type: 'recategorize_merchant', merchant: 'a', category: 'Other' }).success).toBe(false);
  });
});
