import type { FastifyInstance } from 'fastify';
import { aiChatSchema, previousMonthKey } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { aiProvider } from '../providers/ai.js';
import { currentMonth, dashboardFacts } from '../services/analytics.js';
import { buildBudgetOverview, budgetReviewFacts } from '../services/budget-overview.js';
import { visibleCategories } from '../services/categories.js';
import { assistantCanUseTools, conversationHistory, runAssistant } from '../services/assistant.js';
import { applyAssistantAction, assistantActionSchema } from '../services/assistant-actions.js';

function factsForQuestion(question: string, facts: Awaited<ReturnType<typeof dashboardFacts>>) {
  const q = question.toLowerCase();
  const slice: Record<string, unknown> = {
    month: facts.month,
    monthlyIncome: facts.monthlyIncome,
    monthlySpending: facts.monthlySpending,
    leftoverSpend: facts.leftoverSpend,
  };
  if (q.includes('save') || q.includes('afford') || q.includes('buy')) {
    slice.savingsProgress = facts.savingsProgress;
    slice.allocation = facts.allocation;
    slice.wishlist = facts.wishlist;
  }
  if (q.includes('india') || q.includes('transfer')) {
    slice.india = facts.india;
  }
  if (q.includes('chang') || q.includes('why') || q.includes('month')) {
    slice.recommendations = facts.recommendations;
  }
  return slice;
}

export async function aiRoutes(app: FastifyInstance) {
  app.post('/ai/chat', async (request) => {
    const body = aiChatSchema.parse(request.body);
    if (assistantCanUseTools()) return toolChat(request.user.id, body);
    const facts = await dashboardFacts(request.user.id);
    const reviewMonth = /\b(last|previous) month\b/i.test(body.message)
      ? previousMonthKey(currentMonth())
      : currentMonth();
    const budgetReview = budgetReviewFacts(await buildBudgetOverview(request.user.id, reviewMonth));
    const used = { ...factsForQuestion(body.message, facts), budgetReview };
    const conversation =
      body.conversationId
        ? await prisma.aiConversation.findFirst({
            where: { id: body.conversationId, userId: request.user.id },
          })
        : await prisma.aiConversation.create({
            data: { userId: request.user.id, title: body.message.slice(0, 60) },
          });
    if (!conversation) {
      throw Object.assign(new Error('Conversation not found'), { statusCode: 404 });
    }
    await prisma.aiMessage.create({
      data: { conversationId: conversation.id, role: 'user', content: body.message },
    });
    const result = await aiProvider.chat({ question: body.message, facts: used });
    await prisma.aiMessage.create({
      data: {
        conversationId: conversation.id,
        role: 'assistant',
        content: result.reply,
        model: result.model,
        metadataJson: { usedFacts: result.usedFacts },
      },
    });
    return {
      conversationId: conversation.id,
      reply: result.reply,
      model: result.model,
      factsUsed: Object.keys(used),
    };
  });

  /** Run one change the user approved from an assistant proposal card. */
  app.post('/ai/actions/apply', async (request, reply) => {
    const parsed = assistantActionSchema.safeParse((request.body as { action?: unknown })?.action);
    if (!parsed.success) return reply.code(400).send({ error: 'That change is not valid.' });
    try {
      return { ok: true, message: await applyAssistantAction(request.user.id, parsed.data) };
    } catch (error) {
      return reply.code(409).send({ error: error instanceof Error ? error.message : 'Could not apply that change.' });
    }
  });

  app.post('/ai/categorize', async (request) => {
    const body = request.body as { merchant: string; description?: string };
    const categories = await visibleCategories(request.user.id);
    const guess = await aiProvider.categorize({
      merchant: body.merchant,
      description: body.description,
      categories: categories.map((item) => ({ id: item.id, name: item.name })),
    });
    return { guess, estimate: true };
  });

  app.get('/ai/monthly-review', async (request) => {
    const month = (request.query as { month?: string }).month ?? currentMonth();
    const facts = await dashboardFacts(request.user.id, month);
    const budgetReview = budgetReviewFacts(await buildBudgetOverview(request.user.id, month));
    const reviewFacts = {
      month,
      income: facts.monthlyIncome,
      spending: facts.monthlySpending,
      budgetReview,
      wins: budgetReview.underBudget.map((item) => item.category),
      overruns: budgetReview.overBudget.map((item) => item.category),
      savingsAdded: facts.plannedSavings,
      indiaUsd: facts.india.usdAmount,
      recommendations: facts.recommendations,
    };
    const generated = await aiProvider.monthlyReview({ facts: reviewFacts });
    return { month, facts: reviewFacts, narrative: generated.narrative, model: generated.model };
  });
}

async function toolChat(userId: string, body: { message: string; conversationId?: string }) {
  const conversation = body.conversationId
    ? await prisma.aiConversation.findFirst({ where: { id: body.conversationId, userId } })
    : await prisma.aiConversation.create({ data: { userId, title: body.message.slice(0, 60) } });
  if (!conversation) throw Object.assign(new Error('Conversation not found'), { statusCode: 404 });
  const history = await conversationHistory(conversation.id);
  await prisma.aiMessage.create({ data: { conversationId: conversation.id, role: 'user', content: body.message } });
  try {
    const result = await runAssistant(userId, history, body.message);
    await prisma.aiMessage.create({
      data: {
        conversationId: conversation.id,
        role: 'assistant',
        content: result.reply,
        model: result.model,
        metadataJson: { toolsUsed: result.toolsUsed, proposals: result.proposals } as object,
      },
    });
    return {
      conversationId: conversation.id,
      reply: result.reply,
      model: result.model,
      proposals: result.proposals,
      factsUsed: result.toolsUsed,
    };
  } catch (error) {
    console.warn('[ai] assistant failed:', error instanceof Error ? error.message : error);
    return {
      conversationId: conversation.id,
      reply: 'The AI service did not respond. Please try again in a moment.',
      model: null,
      proposals: [],
      factsUsed: [],
    };
  }
}
