import { add, minMoney, money, moneyString } from '../money.js';
import type { AccountType, AccountWidget, WishlistCoverage, WidgetSnapshot } from '../types.js';
import type { BudgetSnapshot, Recommendation } from '../types.js';
import { bankRole, isSavingsAccount, isTaxReserveAccount } from './accounts.js';

export function coverItem(available: string, item: { id: string; name: string; price: string }): WishlistCoverage {
  const funded = minMoney(available, item.price);
  const buyable = money(available).greaterThanOrEqualTo(money(item.price));
  const percent = money(item.price).isZero()
    ? 100
    : Number(funded.dividedBy(money(item.price)).times(100).toFixed(0));
  return {
    itemId: item.id,
    itemName: item.name,
    price: moneyString(item.price),
    funded: moneyString(funded),
    percent,
    buyable,
    label: `${moneyString(funded)}/${moneyString(item.price)} · ${buyable ? 'Buyable' : 'Saving'}`,
  };
}

function shownBalance(account: {
  type: AccountType;
  currentBalance: string;
  availableBalance?: string | null;
}) {
  if (account.type === 'credit') return moneyString(account.currentBalance);
  const live = account.availableBalance ?? account.currentBalance;
  if (money(live).isZero() && !money(account.currentBalance).isZero()) {
    return moneyString(account.currentBalance);
  }
  return moneyString(live);
}

export function accountWidgets(input: {
  accounts: Array<{
    id: string;
    name: string;
    type: AccountType;
    institutionName?: string | null;
    currentBalance: string;
    availableBalance?: string | null;
  }>;
  wishlist: Array<{ id: string; name: string; price: string; priority?: string }>;
  ytdTax?: string;
  emergencyTarget?: string;
}): AccountWidget[] {
  const wishlist = [...input.wishlist].sort((a, b) => {
    const rank = { high: 0, medium: 1, low: 2 } as Record<string, number>;
    return (rank[a.priority ?? 'medium'] ?? 1) - (rank[b.priority ?? 'medium'] ?? 1);
  });
  const taxSetAside = moneyString(
    add(
      '0',
      ...input.accounts
        .filter((account) => isTaxReserveAccount(account.name, account.institutionName))
        .map((account) => shownBalance(account)),
    ),
  );
  const savingsBalance = moneyString(
    add(
      '0',
      ...input.accounts
        .filter((account) => isSavingsAccount(account.name, account.institutionName))
        .map((account) => shownBalance(account)),
    ),
  );
  const savingsNeed = moneyString(input.emergencyTarget ?? '0');
  const ytdTax = moneyString(input.ytdTax ?? '0');

  return input.accounts.map((account) => {
    const isLiability = account.type === 'credit';
    const role = bankRole(account.name, account.institutionName);
    const available = shownBalance(account);
    const coverages =
      role === 'tax' || role === 'savings' || role === 'spending'
        ? []
        : wishlist.slice(0, 3).map((item) => coverItem(available, item));
    const labeledItem =
      role === 'tax'
        ? {
            itemId: account.id,
            itemName: 'YTD tax',
            price: ytdTax,
            funded: taxSetAside,
            percent: money(ytdTax).isZero()
              ? 0
              : Math.min(100, Math.round(Number(money(taxSetAside).dividedBy(money(ytdTax)).times(100).toFixed(0)))),
            buyable: money(taxSetAside).greaterThanOrEqualTo(money(ytdTax)) && !money(ytdTax).isZero(),
            label: `${taxSetAside}/${ytdTax}`,
          }
        : role === 'savings'
          ? {
              itemId: account.id,
              itemName: 'Emergency',
              price: savingsNeed,
              funded: savingsBalance,
              percent: money(savingsNeed).isZero()
                ? 100
                : Math.min(
                    100,
                    Math.round(Number(money(savingsBalance).dividedBy(money(savingsNeed)).times(100).toFixed(0))),
                  ),
              buyable: money(savingsBalance).greaterThanOrEqualTo(money(savingsNeed)),
              label: `${savingsBalance}/${savingsNeed}`,
            }
          : role === 'spending'
            ? {
                itemId: account.id,
                itemName: 'Regular expenses',
                price: moneyString(account.currentBalance),
                funded: available,
                percent: 100,
                buyable: true,
                label: 'Spending',
              }
            : coverages.find((item) => item.buyable) ?? coverages[0] ?? null;
    return {
      id: account.id,
      name: account.name,
      type: account.type,
      institutionName: account.institutionName ?? null,
      available,
      current: moneyString(account.currentBalance),
      isLiability,
      labeledItem,
      coverages,
    };
  });
}

export function widgetSnapshot(input: {
  netWorth: string;
  emergency?: { allocated: string; target: string; name: string } | null;
  budgets: BudgetSnapshot[];
  wishlistLabels: string[];
  recommendations: Recommendation[];
}): WidgetSnapshot {
  const topBudget = input.budgets[0];
  return {
    netWorth: input.netWorth,
    emergencyLabel: input.emergency
      ? `${input.emergency.name} ${input.emergency.allocated}/${input.emergency.target}`
      : 'No emergency fund yet',
    topBudgetLabel: topBudget
      ? `${topBudget.categoryName} ${topBudget.spent}/${topBudget.limitAmount}`
      : 'No budgets',
    topWishlistLabel: input.wishlistLabels[0] ?? 'Wishlist empty',
    recommendationTitle: input.recommendations[0]?.title ?? 'On track',
  };
}
