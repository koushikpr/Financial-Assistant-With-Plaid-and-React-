import type { FastifyInstance } from 'fastify';
import { aiChatSchema } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { aiProvider } from '../providers/ai.js';
import { currentMonth, dashboardFacts } from '../services/analytics.js';
import { visibleCategories } from '../services/categories.js';

function factsForQuestion(question: string, facts: Awaited<ReturnType<typeof dashboardFacts>>) {
  const q = question.toLowerCase();
  const slice: Record<string, unknown> = {
    month: facts.month,
    monthlyIncome: facts.monthlyIncome,
    monthlySpending: facts.monthlySpending,
    leftoverSpend: facts.leftoverSpend,
  };
  if (q.includes('groc')) {
    slice.groceries = facts.budgetHealth.find((item) => item.categoryName === 'Groceries') ?? null;
  }
  if (q.includes('save') || q.includes('afford') || q.includes('buy')) {
    slice.savingsProgress = facts.savingsProgress;
    slice.allocation = facts.allocation;
    slice.wishlist = facts.wishlist;
  }
  if (q.includes('india') || q.includes('transfer')) {
    slice.india = facts.india;
  }
  if (q.includes('budget') || q.includes('over') || q.includes('cut')) {
    slice.budgetHealth = facts.budgetHealth;
  }
  if (q.includes('chang') || q.includes('why') || q.includes('month')) {
    slice.recommendations = facts.recommendations;
  }
  return slice;
}

export async function aiRoutes(app: FastifyInstance) {
  app.post('/ai/chat', async (request) => {
    const body = aiChatSchema.parse(request.body);
    const facts = await dashboardFacts(request.user.id);
    const used = factsForQuestion(body.message, facts);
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
    const reviewFacts = {
      month,
      income: facts.monthlyIncome,
      spending: facts.monthlySpending,
      wins: facts.budgetHealth.filter((item) => item.status === 'healthy').map((item) => item.categoryName),
      overruns: facts.budgetHealth.filter((item) => item.status === 'over').map((item) => item.categoryName),
      savingsAdded: facts.plannedSavings,
      indiaUsd: facts.india.usdAmount,
      recommendations: facts.recommendations,
    };
    const generated = await aiProvider.monthlyReview({ facts: reviewFacts });
    return { month, facts: reviewFacts, narrative: generated.narrative, model: generated.model };
  });
}
