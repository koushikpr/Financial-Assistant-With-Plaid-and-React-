import {
  accountWidgets,
  buildBudgetSnapshot,
  computeNetWorth,
  daysRemainingInMonth,
  emergencyFundFrom,
  leftoverSpendable,
  monthBounds,
  monthKey,
  periodDelta,
  plannedSavingsFrom,
  previewAllocation,
  previousMonthKey,
  recommendationsFrom,
  savingsProgress,
  spendingTotalExcludingTransfers,
  summarizeTransfers,
  mergeIndiaMoney,
  evaluateAffordability,
  widgetSnapshot,
  buildSpendingPlanner,
  plannerKeys,
  FEATURED_BUDGET_NAMES,
  estimatePayrollTax,
  isCountedTaxIncome,
  isEarmarkedAccount,
  isSavingsAccount,
  isSpendingAccount,
  sumAccountBalances,
  taxReserveFrom,
  US_STATE_TAX,
} from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { asMoney } from '../lib/serialize.js';
import { applyInternalTransferMatches } from './internal-transfers.js';

export function currentMonth(date = new Date()): string {
  return monthKey(date);
}

export async function monthTransactions(userId: string, month: string) {
  const { start, end } = monthBounds(month);
  return prisma.transaction.findMany({
    where: { userId, transactionDate: { gte: start, lte: end } },
    include: { category: true, account: { include: { institution: true } } },
    orderBy: { transactionDate: 'desc' },
  });
}

export async function buildBudgetSnapshots(userId: string, month: string, asOf = new Date()) {
  const [budgets, transactions] = await Promise.all([
    prisma.budget.findMany({
      where: { userId, month },
      include: { category: true },
    }),
    monthTransactions(userId, month),
  ]);
  const snapshots = budgets.map((budget) => {
    const spent = transactions
      .filter(
        (tx) =>
          tx.categoryId === budget.categoryId &&
          tx.transactionType === 'expense' &&
          tx.category?.name !== 'Money sent to India' &&
          !isEarmarkedAccount(tx.account?.name ?? '', tx.account?.institution?.name),
      )
      .reduce((sum, tx) => sum + Number(asMoney(tx.amount)), 0);
    return buildBudgetSnapshot({
      categoryId: budget.categoryId,
      categoryName: budget.category.name,
      month,
      limitAmount: asMoney(budget.limitAmount),
      spent: spent.toFixed(2),
      asOf,
      alertThreshold: Number(budget.alertThreshold),
    });
  });
  const covered = new Set(snapshots.map((item) => item.categoryName));
  const extras = new Map<string, { categoryId: string; categoryName: string; spent: number }>();
  for (const tx of transactions) {
    if (tx.transactionType !== 'expense') continue;
    const name = tx.category?.name ?? 'Uncategorized';
    if (name === 'Money sent to India' || covered.has(name)) continue;
    if (isEarmarkedAccount(tx.account?.name ?? '', tx.account?.institution?.name)) continue;
    const current = extras.get(name) ?? {
      categoryId: tx.categoryId ?? `uncategorized-${name}`,
      categoryName: name,
      spent: 0,
    };
    current.spent += Number(asMoney(tx.amount));
    extras.set(name, current);
  }
  return [
    ...snapshots,
    ...[...extras.values()].map((item) =>
      buildBudgetSnapshot({
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        month,
        limitAmount: '0.00',
        spent: item.spent.toFixed(2),
        asOf,
      }),
    ),
  ];
}

export function withCoreBudgetTabs(
  snapshots: ReturnType<typeof buildBudgetSnapshot>[],
  month: string,
  rentAmount: string,
) {
  const extras = FEATURED_BUDGET_NAMES.filter(
    (name) => !snapshots.some((item) => item.categoryName === name),
  ).map((name) =>
    buildBudgetSnapshot({
      categoryId: `synthetic-${name}`,
      categoryName: name,
      month,
      limitAmount: name === 'Rent' ? rentAmount : '0.00',
      spent: '0.00',
    }),
  );
  const preferred = [...snapshots, ...extras].sort((a, b) => {
    const rank = (name: string) => {
      const index = FEATURED_BUDGET_NAMES.indexOf(name as (typeof FEATURED_BUDGET_NAMES)[number]);
      return index === -1 ? 99 : index;
    };
    return rank(a.categoryName) - rank(b.categoryName);
  });
  return preferred;
}

export async function dashboardFacts(userId: string, month = currentMonth()) {
  await applyInternalTransferMatches(userId);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const priorMonth = previousMonthKey(month);
  const [accounts, transactions, priorTransactions, goals, transfers, wishlist, snapshots, indiaTx, tax] =
    await Promise.all([
      prisma.account.findMany({
        where: { userId, connectionStatus: { not: 'disconnected' } },
        include: { institution: true },
      }),
      monthTransactions(userId, month),
      monthTransactions(userId, priorMonth),
      prisma.savingsGoal.findMany({ where: { userId, status: 'active' } }),
      prisma.transfer.findMany({ where: { userId } }),
      prisma.wishlistItem.findMany({ where: { userId, status: 'planned' } }),
      buildBudgetSnapshots(userId, month),
      prisma.transaction.findMany({
        where: { userId, category: { name: 'Money sent to India' } },
        select: { amount: true, transactionDate: true },
      }),
      taxFacts(userId, month),
    ]);

  const accountMeta = accounts.map((account) => ({
    name: account.name,
    institutionName: account.institution?.name,
    balance: asMoney(account.availableBalance ?? account.currentBalance),
  }));
  const chaseAccounts = accounts.filter((account) =>
    isSpendingAccount(account.name, account.institution?.name),
  );
  const spendingAccounts =
    chaseAccounts.length > 0
      ? chaseAccounts
      : accounts.filter((account) => !isEarmarkedAccount(account.name, account.institution?.name));
  const availableMoney = spendingAccounts
    .reduce((sum, account) => sum + Number(asMoney(account.availableBalance ?? account.currentBalance)), 0)
    .toFixed(2);
  const savingsMoney = sumAccountBalances(accountMeta, isSavingsAccount);
  const incomeTx = transactions.filter((tx) => tx.transactionType === 'income');
  const expenseTx = transactions.filter(
    (tx) =>
      tx.transactionType === 'expense' &&
      tx.category?.name !== 'Money sent to India' &&
      !isEarmarkedAccount(tx.account?.name ?? '', tx.account?.institution?.name),
  );
  const monthlyIncome = incomeTx.reduce((sum, tx) => sum + Number(asMoney(tx.amount)), 0).toFixed(2);
  const monthlySpending = spendingTotalExcludingTransfers({
    expenses: expenseTx.map((tx) => asMoney(tx.amount)),
    indiaTransferAmounts: transfers
      .filter((item) => item.transferType === 'india')
      .map((item) => asMoney(item.amount)),
  });
  const plannedSavings = plannedSavingsFrom(
    goals.map((goal) => ({
      id: goal.id,
      name: goal.name,
      priority: goal.priority,
      monthlyTarget: goal.monthlyTarget ? asMoney(goal.monthlyTarget) : null,
      currentAmount: asMoney(goal.currentAmount),
      targetAmount: asMoney(goal.targetAmount),
    })),
  );
  const upcomingFixed = asMoney(user.rentAmount);
  const budgetHealth = withCoreBudgetTabs(snapshots, month, upcomingFixed);
  const leftover = leftoverSpendable({
    availableMoney,
    upcomingFixed,
    plannedSavings: '0.00',
  });
  const allocation = previewAllocation({
    month,
    income: monthlyIncome,
    requiredSpending: monthlySpending,
    plannedSavings,
    budgets: snapshots,
    goals: goals.map((goal) => ({
      id: goal.id,
      name: goal.name,
      priority: goal.priority,
      monthlyTarget: goal.monthlyTarget ? asMoney(goal.monthlyTarget) : null,
      currentAmount: asMoney(goal.currentAmount),
      targetAmount: asMoney(goal.targetAmount),
    })),
  });
  const affordability = wishlist.slice(0, 3).map((item) =>
    evaluateAffordability({
      itemName: item.name,
      price: asMoney(item.price),
      availableMoney: leftover,
      upcomingFixedExpenses: '0.00',
      remainingFlexibleBudget: leftover,
      plannedMonthlySavings: '0.00',
      daysRemainingInMonth: daysRemainingInMonth(),
    }),
  );
  const priorSpending = spendingTotalExcludingTransfers({
    expenses: priorTransactions
      .filter(
        (tx) =>
          tx.transactionType === 'expense' &&
          tx.category?.name !== 'Money sent to India' &&
          !isEarmarkedAccount(tx.account?.name ?? '', tx.account?.institution?.name),
      )
      .map((tx) => asMoney(tx.amount)),
    indiaTransferAmounts: [],
  });
  const priorIncome = priorTransactions
    .filter((tx) => tx.transactionType === 'income')
    .reduce((sum, tx) => sum + Number(asMoney(tx.amount)), 0)
    .toFixed(2);
  const netWorth = computeNetWorth(
    accounts.map((account) => ({
      type: account.type,
      currentBalance: asMoney(account.currentBalance),
    })),
  );
  const hasEmergencyBank = accountMeta.some((account) =>
    isSavingsAccount(account.name, account.institutionName),
  );
  const emergency = emergencyFundFrom(
    goals.map((goal) => ({
      name: goal.name,
      currentAmount: asMoney(goal.currentAmount),
      targetAmount: asMoney(goal.targetAmount),
    })),
    hasEmergencyBank ? { allocated: savingsMoney, name: 'Chime' } : null,
  );
  const emergencyTarget = asMoney(
    goals.find((goal) => /emergency/i.test(goal.name))?.targetAmount ??
      goals.find((goal) => goal.name.toLowerCase().includes('fund'))?.targetAmount ??
      '0',
  );
  const accountsWidget = accountWidgets({
    accounts: accounts.map((account) => ({
      id: account.id,
      name: account.name,
      type: account.type,
      institutionName: account.institution?.name,
      currentBalance: asMoney(account.currentBalance),
      availableBalance: account.availableBalance ? asMoney(account.availableBalance) : null,
    })),
    wishlist: wishlist.map((item) => ({
      id: item.id,
      name: item.name,
      price: asMoney(item.price),
      priority: item.priority,
    })),
    ytdTax: tax.estimate.ytdTotal,
    emergencyTarget,
  });
  const wishlistCards = wishlist.map((item) => {
    const result = evaluateAffordability({
      itemName: item.name,
      price: asMoney(item.price),
      availableMoney: leftover,
      upcomingFixedExpenses: '0.00',
      remainingFlexibleBudget: leftover,
      plannedMonthlySavings: '0.00',
      daysRemainingInMonth: daysRemainingInMonth(),
    });
    return {
      id: item.id,
      name: item.name,
      price: asMoney(item.price),
      category: item.category,
      priority: item.priority,
      affordable: result.affordable,
      impact: result.impact,
      explanation: result.explanation,
    };
  });
  const clarificationCount = await prisma.transaction.count({
    where: { userId, categorizationStatus: 'needs_clarification' },
  });
  const recommendations = recommendationsFrom({
    allocation,
    budgets: budgetHealth,
    wishlist: affordability,
    clarificationCount,
  });
  const savings = savingsProgress(
    savingsMoney,
    goals.length
      ? goals.reduce((sum, goal) => sum + Number(asMoney(goal.targetAmount)), 0).toFixed(2)
      : savingsMoney,
  );
  const indiaRecords = mergeIndiaMoney({
    transfers: transfers.map((item) => ({
      transferType: item.transferType,
      amount: asMoney(item.amount),
      destinationAmount: item.destinationAmount ? asMoney(item.destinationAmount) : null,
      fee: item.fee ? asMoney(item.fee) : null,
      transferDate: item.transferDate,
    })),
    categorized: indiaTx.map((item) => ({
      amount: asMoney(item.amount),
      date: item.transactionDate,
    })),
  });
  const india = summarizeTransfers(indiaRecords, monthBounds(month));
  const indiaNetWorth = summarizeTransfers(indiaRecords);

  return {
    month,
    availableMoney,
    monthlyIncome,
    monthlySpending,
    remainingAfterSpend: leftover,
    leftoverSpend: leftover,
    savingsMoney,
    rentAmount: upcomingFixed,
    plannedSavings,
    savingsProgress: savings,
    budgetHealth,
    recommendations,
    allocation,
    recentTransactions: transactions.slice(0, 8),
    wishlist: affordability,
    wishlistCards,
    india,
    indiaNetWorth,
    clarificationCount,
    netWorth,
    emergencyFund: emergency,
    taxReserve: tax.reserve,
    accounts: accountsWidget,
    spendingDelta: periodDelta(monthlySpending, priorSpending),
    incomeDelta: periodDelta(monthlyIncome, priorIncome),
    widgetSnapshot: widgetSnapshot({
      netWorth: netWorth.netWorth,
      emergency,
      budgets: budgetHealth,
      wishlistLabels: accountsWidget.flatMap((account) =>
        account.labeledItem ? [`${account.name}: ${account.labeledItem.itemName} ${account.labeledItem.label}`] : [],
      ),
      recommendations,
    }),
  };
}

export async function spendingPlannerFacts(
  userId: string,
  month = currentMonth(),
  range: 'monthly' | 'quarterly' | 'yearly' = 'monthly',
  accountIds?: string[],
) {
  const keys = plannerKeys(month, range);
  const start = monthBounds(keys[0] ?? month).start;
  const end = monthBounds(keys[keys.length - 1] ?? month).end;
  const rows = await prisma.transaction.findMany({
    where: {
      userId,
      transactionDate: { gte: start, lte: end },
      ...(accountIds?.length ? { accountId: { in: accountIds } } : {}),
    },
    include: { category: true, account: { include: { institution: true } } },
  });
  const buckets: Record<string, { spent: number; income: number }> = {};
  const selectedCategories = new Map<string, number>();
  for (const row of rows) {
    const key = monthKey(row.transactionDate);
    buckets[key] ??= { spent: 0, income: 0 };
    const amount = Number(asMoney(row.amount));
    if (row.transactionType === 'income') {
      buckets[key].income += amount;
      continue;
    }
    if (row.transactionType !== 'expense') continue;
    if (row.category?.name === 'Money sent to India') continue;
    if (isEarmarkedAccount(row.account?.name ?? '', row.account?.institution?.name)) continue;
    buckets[key].spent += amount;
    const inCategoryWindow = range === 'monthly' ? key === month : keys.includes(key);
    if (inCategoryWindow) {
      const name = row.category?.name ?? 'Uncategorized';
      selectedCategories.set(name, (selectedCategories.get(name) ?? 0) + amount);
    }
  }
  return buildSpendingPlanner({
    month,
    range,
    buckets: Object.fromEntries(
      Object.entries(buckets).map(([key, value]) => [
        key,
        { spent: value.spent.toFixed(2), income: value.income.toFixed(2) },
      ]),
    ),
    categories: [...selectedCategories.entries()].map(([name, amount]) => ({
      name,
      amount: amount.toFixed(2),
    })),
  });
}

export async function taxFacts(userId: string, month = currentMonth()) {
  await applyInternalTransferMatches(userId);
  await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const taxRow = await prisma.$queryRaw<Array<{ tax_state: string | null; tax_state_rate: unknown }>>`
    SELECT tax_state, tax_state_rate FROM users WHERE id = ${userId}
  `;
  const taxState = taxRow[0]?.tax_state ?? null;
  const rawRate = taxRow[0]?.tax_state_rate;
  const year = month.slice(0, 4);
  const yearStart = new Date(`${year}-01-01T00:00:00.000Z`);
  const { start: monthStart, end: monthEnd } = monthBounds(month);
  const [rows, accounts] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId, transactionDate: { gte: yearStart, lte: monthEnd } },
      include: { account: { select: { name: true } }, category: { select: { id: true, name: true } } },
      orderBy: { transactionDate: 'desc' },
    }),
    prisma.account.findMany({
      where: { userId, connectionStatus: { not: 'disconnected' } },
      include: { institution: true },
    }),
  ]);
  const listed = rows.filter((row) =>
    isCountedTaxIncome(row.merchant, row.description, row.transactionType),
  );
  const estimated = listed.filter((row) => !row.excludeFromTax && !row.taxWithheld);
  const withheld = listed.filter((row) => !row.excludeFromTax && row.taxWithheld);
  const monthRows = estimated.filter(
    (row) => row.transactionDate >= monthStart && row.transactionDate <= monthEnd,
  );
  const sum = (list: typeof estimated) =>
    list.reduce((total, row) => total + Number(asMoney(row.amount)), 0).toFixed(2);
  const monthsElapsed = Math.max(1, Number(month.slice(5, 7) || 1));
  const override = rawRate == null ? null : Number(rawRate);
  const estimate = estimatePayrollTax({
    monthIncome: sum(monthRows),
    ytdIncome: sum(estimated),
    monthsElapsed,
    stateCode: taxState,
    overrideRate: Number.isFinite(override) ? override : null,
  });
  const reserve = taxReserveFrom({
    ytdTax: estimate.ytdTotal,
    accounts: accounts.map((account) => ({
      name: account.name,
      institutionName: account.institution?.name,
      currentBalance: asMoney(account.currentBalance),
    })),
  });
  const mapDeposit = (row: (typeof listed)[number]) => ({
    id: row.id,
    merchant: row.merchant,
    amount: asMoney(row.amount),
    date: row.transactionDate.toISOString(),
    account: row.account?.name ?? null,
    categoryId: row.category?.id ?? null,
    categoryName: row.category?.name ?? null,
    excludeFromTax: row.excludeFromTax,
    taxWithheld: row.taxWithheld,
  });
  return {
    month,
    year,
    estimate,
    reserve,
    withheldIncome: sum(withheld),
    estimatedIncome: sum(estimated),
    deposits: monthRows.map(mapDeposit),
    ytdDeposits: listed.map(mapDeposit),
    states: US_STATE_TAX,
    taxState,
    taxStateRate: Number.isFinite(override) ? override : null,
  };
}

export async function affordabilityForItem(userId: string, itemId: string) {
  const item = await prisma.wishlistItem.findFirst({ where: { id: itemId, userId } });
  if (!item) throw Object.assign(new Error('Wishlist item not found'), { statusCode: 404 });
  const facts = await dashboardFacts(userId);
  return evaluateAffordability({
    itemName: item.name,
    price: asMoney(item.price),
    availableMoney: facts.leftoverSpend,
    upcomingFixedExpenses: '0.00',
    remainingFlexibleBudget: facts.leftoverSpend,
    plannedMonthlySavings: '0.00',
    daysRemainingInMonth: daysRemainingInMonth(),
    targetDate: item.desiredDate,
  });
}
