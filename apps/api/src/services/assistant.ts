import { monthKey, projectYearEnd } from '@finance-os/shared';
import { env } from '../env.js';
import { prisma } from '../prisma.js';
import { asMoney } from '../lib/serialize.js';
import { currentMonth, dashboardFacts, spendingPlannerFacts, taxFacts } from './analytics.js';
import { buildBudgetOverview } from './budget-overview.js';
import { visibleCategories } from './categories.js';
import { listSubscriptionsWithReview } from './subscriptions.js';
import { assistantActionSchema, describeAction, type ProposedAction } from './assistant-actions.js';

/** Max model round-trips per question (lookups + final answer). */
const MAX_STEPS = 6;

type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } };
export type AgentMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

const monthParam = { type: 'string', description: 'Month as YYYY-MM. Defaults to the current month.' };

const READ_TOOLS = [
  {
    name: 'get_spending',
    description:
      'Income, spending and net for a month, quarter or year, with spending by category. India transfers, card payments and transfers between own accounts are already excluded.',
    parameters: {
      type: 'object',
      properties: { month: monthParam, range: { type: 'string', enum: ['monthly', 'quarterly', 'yearly'] } },
    },
  },
  {
    name: 'get_budgets',
    description: 'Budget limits, spending, remaining and status for each category in a month.',
    parameters: { type: 'object', properties: { month: monthParam } },
  },
  {
    name: 'search_transactions',
    description: 'Find transactions by merchant text and/or category name. Returns up to 40, newest first.',
    parameters: {
      type: 'object',
      properties: {
        merchant: { type: 'string', description: 'Case-insensitive text contained in the merchant name.' },
        category: { type: 'string', description: 'Exact category name, or "Uncategorized".' },
        month: { type: 'string', description: 'Limit to one month (YYYY-MM). Omit for the whole history.' },
      },
    },
  },
  {
    name: 'get_tax_and_balances',
    description:
      'Current US bank and card balances, net worth, estimated income tax so far this year (flat federal + state rate), tax already set aside, and average monthly spending.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'project_year_end',
    description:
      'Project how much money will be left by year end (or another date) after expected extra income, typical spending and estimated income tax. Use for "how much will I have" questions.',
    parameters: {
      type: 'object',
      properties: {
        additionalIncome: { type: 'number', description: 'Extra income expected before the end date, in USD. 0 if none.' },
        additionalIncomeIsAfterTax: { type: 'boolean', description: 'True if that income is already after tax. Default false.' },
        includeSpending: { type: 'boolean', description: 'Subtract typical spending until the end date. Default true.' },
        monthlySpending: { type: 'number', description: 'Override the monthly spending estimate.' },
        endDate: { type: 'string', description: 'YYYY-MM-DD. Defaults to December 31 this year.' },
      },
      required: ['additionalIncome'],
    },
  },
  {
    name: 'list_categories',
    description: 'All active category names.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'list_subscriptions',
    description: 'Detected and confirmed subscriptions with price, frequency, status and the confirmed monthly total.',
    parameters: { type: 'object', properties: {} },
  },
];

const WRITE_TOOLS = [
  {
    name: 'propose_create_category',
    description: 'Propose a new spending category, optionally with a monthly budget. The user must approve it.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        monthlyBudget: { type: 'number', description: 'Optional budget limit in USD.' },
        month: monthParam,
      },
      required: ['name'],
    },
  },
  {
    name: 'propose_set_budget',
    description: 'Propose setting (or with amount 0, removing) the budget limit for an existing category in a month. The user must approve it.',
    parameters: {
      type: 'object',
      properties: { category: { type: 'string' }, amount: { type: 'number' }, month: monthParam },
      required: ['category', 'amount'],
    },
  },
  {
    name: 'propose_recategorize_merchant',
    description:
      'Propose moving every transaction whose merchant contains the given text into a category, and remembering that for future transactions. The user must approve it.',
    parameters: {
      type: 'object',
      properties: {
        merchant: { type: 'string' },
        category: { type: 'string' },
        rememberForFuture: { type: 'boolean' },
      },
      required: ['merchant', 'category'],
    },
  },
  {
    name: 'propose_update_subscription',
    description: 'Propose confirming a subscription, marking it cancelled, or marking it as not a subscription. The user must approve it.',
    parameters: {
      type: 'object',
      properties: {
        subscription: { type: 'string', description: 'Subscription name or merchant.' },
        status: { type: 'string', enum: ['confirmed', 'cancelled', 'ignored'] },
      },
      required: ['subscription', 'status'],
    },
  },
];

const WRITE_TYPES: Record<string, string> = {
  propose_create_category: 'create_category',
  propose_set_budget: 'set_budget',
  propose_recategorize_merchant: 'recategorize_merchant',
  propose_update_subscription: 'update_subscription',
};

export function systemPrompt(today = new Date()) {
  return [
    `You are the Finance OS assistant for one person's own finances. Today is ${today.toISOString().slice(0, 10)} (current month ${monthKey(today)}).`,
    'Use the lookup tools for every figure; never invent balances, transactions or amounts. Say "so far" for the current month.',
    'Spending figures already exclude money sent to India, credit card payments and transfers between own accounts.',
    'For "how much will I have" or after-tax questions, call project_year_end (or get_tax_and_balances) and answer with the number: give the after-tax balance first, then list every line of the returned breakdown exactly as given (they add up to the total), then one short line on assumptions. Treat stated income as before tax unless the user says otherwise. You may do these estimates; just label them as estimates.',
    'When the user asks to change something (create a category, set or change a budget, move a merchant to a category, confirm or cancel a subscription),',
    'call the matching propose_* tool. Proposals are shown to the user as cards with an Apply button; nothing changes until they press it.',
    'Look up exact category names before proposing, and when a new category is needed, propose creating it before moving transactions into it.',
    'After proposing, say briefly what you proposed and that they can apply it.',
    'Style: lead with a one-sentence answer, then at most 6 flat bullets with one line each (e.g. "Dining: $36.80 of $200, $163.20 left"). Mention only what matters (over budget, on pace to exceed, biggest items). No nested lists or headings. Do not give investment advice.',
  ].join(' ');
}

const tools = [...READ_TOOLS, ...WRITE_TOOLS].map((tool) => ({ type: 'function' as const, function: tool }));

const money = (value: unknown) => asMoney(value as never);

async function runReadTool(userId: string, name: string, args: Record<string, unknown>): Promise<unknown> {
  const month = typeof args.month === 'string' && /^\d{4}-\d{2}$/.test(args.month) ? args.month : currentMonth();
  switch (name) {
    case 'get_spending': {
      const range = args.range === 'quarterly' || args.range === 'yearly' ? args.range : 'monthly';
      const planner = await spendingPlannerFacts(userId, month, range);
      return {
        period: planner.title,
        income: planner.income,
        spent: planner.spent,
        net: planner.net,
        averageMonthlySpending: planner.averageSpending,
        byCategory: planner.categories.map((row) => ({ category: row.name, amount: row.amount })),
      };
    }
    case 'get_budgets': {
      const overview = await buildBudgetOverview(userId, month);
      return {
        month,
        dayOfMonth: overview.dayOfMonth,
        totals: overview.totals,
        categories: overview.rows
          .filter((row) => row.hasBudget || Number(row.spent) > 0)
          .map((row) => ({
            category: row.name,
            limit: row.hasBudget ? row.limit : null,
            spent: row.spent,
            remaining: row.hasBudget ? row.remaining : null,
            status: row.status,
            projectedMonthEnd: row.projectedMonthEnd,
          })),
      };
    }
    case 'search_transactions': {
      const where: Record<string, unknown> = { userId };
      if (typeof args.merchant === 'string' && args.merchant.trim()) {
        where.merchant = { contains: args.merchant.trim(), mode: 'insensitive' };
      }
      if (typeof args.category === 'string' && args.category.trim()) {
        if (args.category === 'Uncategorized') where.categoryId = null;
        else where.category = { is: { name: { equals: args.category.trim(), mode: 'insensitive' } } };
      }
      if (typeof args.month === 'string' && /^\d{4}-\d{2}$/.test(args.month)) {
        const [y, m] = args.month.split('-').map(Number);
        where.transactionDate = { gte: new Date(Date.UTC(y!, m! - 1, 1)), lt: new Date(Date.UTC(y!, m!, 1)) };
      }
      const [rows, count] = await Promise.all([
        prisma.transaction.findMany({
          where,
          include: { category: true, account: true },
          orderBy: { transactionDate: 'desc' },
          take: 40,
        }),
        prisma.transaction.count({ where }),
      ]);
      return {
        totalMatches: count,
        shown: rows.length,
        transactions: rows.map((row) => ({
          date: row.transactionDate.toISOString().slice(0, 10),
          merchant: row.merchant,
          amount: money(row.amount),
          type: row.transactionType,
          category: row.category?.name ?? 'Uncategorized',
          account: row.account?.name,
        })),
      };
    }
    case 'get_tax_and_balances':
      return taxAndBalances(userId);
    case 'project_year_end': {
      const facts = await taxAndBalances(userId);
      const end = typeof args.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.endDate) ? new Date(`${args.endDate}T23:59:59.000Z`) : undefined;
      const spending = Number(args.monthlySpending);
      return projectYearEnd({
        netWorthNow: facts.netWorth,
        ytdTaxOwed: facts.tax.ytdTaxOwed,
        combinedTaxRate: facts.tax.combinedRate,
        additionalIncome: String(Math.max(0, Number(args.additionalIncome) || 0)),
        additionalIncomeIsAfterTax: args.additionalIncomeIsAfterTax === true,
        includeSpending: args.includeSpending !== false,
        monthlySpending: Number.isFinite(spending) && spending > 0 ? spending.toFixed(2) : facts.averageMonthlySpending,
        now: new Date(),
        endDate: end,
      });
    }
    case 'list_categories': {
      const categories = await visibleCategories(userId);
      return categories.map((item) => item.name);
    }
    case 'list_subscriptions': {
      const subs = await listSubscriptionsWithReview(userId);
      const confirmed = subs.filter((sub) => sub.status === 'confirmed');
      return {
        confirmedMonthlyTotal: confirmed.reduce((sum, sub) => sum + Number(sub.monthlyAmount), 0).toFixed(2),
        subscriptions: subs
          .filter((sub) => !sub.ended)
          .map((sub) => ({
            name: sub.name,
            amount: money(sub.amount),
            frequency: sub.frequency,
            status: sub.status,
            lastCharged: sub.lastChargeDate,
            needsAnswer: sub.question?.kind ?? null,
          })),
      };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

async function taxAndBalances(userId: string) {
  const month = currentMonth();
  const [facts, tax, planner] = await Promise.all([
    dashboardFacts(userId, month),
    taxFacts(userId, month),
    spendingPlannerFacts(userId, month, 'monthly'),
  ]);
  return {
    netWorth: money(facts.netWorth.netWorth),
    bankBalances: money(facts.netWorth.assets),
    cardBalances: money(facts.netWorth.liabilities),
    averageMonthlySpending: money(planner.averageSpending),
    tax: {
      year: tax.year,
      combinedRate: tax.estimate.combinedRate,
      federalRate: tax.estimate.federalRate,
      state: tax.estimate.stateName ?? tax.estimate.stateCode,
      stateRate: tax.estimate.stateRate,
      taxableIncomeSoFar: tax.estimate.ytdIncome,
      ytdTaxOwed: tax.estimate.ytdTotal,
      setAsideInTaxAccounts: tax.reserve.setAside,
      stillToSetAside: tax.reserve.remaining,
      incomeWithTaxAlreadyWithheld: tax.withheldIncome,
    },
    note: 'Tax is a flat-rate estimate, not a filed return. Balances are US only; money sent to India is excluded.',
  };
}

async function callModel(messages: AgentMessage[]) {
  const response = await fetch(`${env.openrouterBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.openrouterApiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': env.webOrigin,
      'X-Title': 'Personal Finance OS',
    },
    body: JSON.stringify({ model: env.openrouterModel, messages, tools, temperature: 0.2 }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`OpenRouter ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const data = (await response.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string | null; tool_calls?: ToolCall[] } }>;
  };
  const message = data.choices?.[0]?.message;
  if (!message) throw new Error('OpenRouter returned no message');
  return { message, model: data.model ?? env.openrouterModel };
}

export function assistantCanUseTools() {
  return env.aiProvider === 'openrouter' && Boolean(env.openrouterApiKey);
}

/**
 * Answer one user message with tool calling. Lookups run immediately; changes come back as
 * proposals for the user to approve.
 *
 * @param history - Earlier turns of this conversation (user/assistant text only)
 */
export async function runAssistant(userId: string, history: AgentMessage[], message: string) {
  const messages: AgentMessage[] = [{ role: 'system', content: systemPrompt() }, ...history, { role: 'user', content: message }];
  const proposals: ProposedAction[] = [];
  const pendingCategories = new Set<string>();
  const toolsUsed: string[] = [];
  let model = env.openrouterModel;

  for (let step = 0; step < MAX_STEPS; step += 1) {
    const result = await callModel(messages);
    model = result.model;
    const calls = result.message.tool_calls ?? [];
    if (calls.length === 0) {
      return { reply: result.message.content?.trim() || 'Done.', proposals, toolsUsed, model };
    }
    messages.push({ role: 'assistant', content: result.message.content ?? null, tool_calls: calls });
    for (const call of calls) {
      const name = call.function.name;
      toolsUsed.push(name);
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>;
      } catch {
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify({ error: 'Arguments were not valid JSON' }) });
        continue;
      }
      let output: unknown;
      if (WRITE_TYPES[name]) {
        const parsed = assistantActionSchema.safeParse({ ...args, type: WRITE_TYPES[name] });
        if (!parsed.success) {
          output = { error: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ') };
        } else {
          const proposal = await describeAction(userId, parsed.data, pendingCategories);
          if (parsed.data.type === 'create_category' && !proposal.problem) pendingCategories.add(parsed.data.name.toLowerCase());
          proposals.push(proposal);
          output = proposal.problem
            ? { proposed: proposal.summary, warning: proposal.problem }
            : { proposed: proposal.summary, status: 'Shown to the user for approval. Not applied yet.' };
        }
      } else {
        try {
          output = await runReadTool(userId, name, args);
        } catch (error) {
          output = { error: error instanceof Error ? error.message : 'Lookup failed' };
        }
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(output).slice(0, 12_000) });
    }
  }
  return {
    reply: proposals.length
      ? 'I prepared the changes below. Review and apply the ones you want.'
      : 'I could not finish that in a few steps. Try asking something narrower.',
    proposals,
    toolsUsed,
    model,
  };
}

/** Earlier turns of a conversation, oldest first, as plain user/assistant messages. */
export async function conversationHistory(conversationId: string, limit = 12): Promise<AgentMessage[]> {
  const rows = await prisma.aiMessage.findMany({
    where: { conversationId, role: { in: ['user', 'assistant'] } },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  return rows.reverse().map((row) => ({ role: row.role as 'user' | 'assistant', content: row.content }));
}
