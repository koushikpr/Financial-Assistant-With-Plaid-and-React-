import type { FastifyInstance } from 'fastify';
import { moneyString, subtract } from '@finance-os/shared';
import { serialize } from '../lib/serialize.js';
import {
  buildBudgetSnapshots,
  currentMonth,
  dashboardFacts,
  spendingPlannerFacts,
  taxFacts,
} from '../services/analytics.js';

export async function analyticsRoutes(app: FastifyInstance) {
  app.get('/analytics/dashboard', async (request) => {
    const month = (request.query as { month?: string }).month ?? currentMonth();
    const facts = await dashboardFacts(request.user.id, month);
    return serialize(facts);
  });

  app.get('/analytics/spending', async (request) => {
    const query = request.query as {
      month?: string;
      range?: 'monthly' | 'quarterly' | 'yearly';
      accountIds?: string;
    };
    const month = query.month ?? currentMonth();
    const range = query.range ?? 'monthly';
    const accountIds = query.accountIds
      ?.split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const planner = await spendingPlannerFacts(
      request.user.id,
      month,
      range,
      accountIds?.length ? accountIds : undefined,
    );
    return serialize(planner);
  });

  app.get('/analytics/budgets', async (request) => {
    const month = (request.query as { month?: string }).month ?? currentMonth();
    return { month, snapshots: await buildBudgetSnapshots(request.user.id, month) };
  });

  app.get('/analytics/savings', async (request) => {
    const facts = await dashboardFacts(request.user.id);
    return {
      progress: facts.savingsProgress,
      allocation: facts.allocation,
      emergencyFund: facts.emergencyFund,
    };
  });

  app.get('/analytics/widgets', async (request) => {
    const month = (request.query as { month?: string }).month ?? currentMonth();
    const [facts, planner, tax] = await Promise.all([
      dashboardFacts(request.user.id, month),
      spendingPlannerFacts(request.user.id, month, 'monthly'),
      taxFacts(request.user.id, month),
    ]);
    return serialize({
      month,
      netWorth: facts.netWorth,
      emergencyFund: facts.emergencyFund,
      leftoverSpend: facts.leftoverSpend,
      availableMoney: facts.availableMoney,
      plannedSavings: facts.plannedSavings,
      spendingDelta: facts.spendingDelta,
      incomeDelta: facts.incomeDelta,
      budgetHealth: facts.budgetHealth,
      recommendations: facts.recommendations,
      wishlistCards: facts.wishlistCards,
      accounts: facts.accounts,
      widgetSnapshot: facts.widgetSnapshot,
      indiaNetWorth: facts.indiaNetWorth,
      avgMonthlyExpenses: planner.averageSpending,
      taxReserve: tax.reserve,
      netWorthAfterTax: moneyString(subtract(facts.netWorth.netWorth, tax.reserve.ytdTax)),
    });
  });

  app.get('/analytics/tax', async (request) => {
    const month = (request.query as { month?: string }).month ?? currentMonth();
    return serialize(await taxFacts(request.user.id, month));
  });
}
