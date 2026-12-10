import type { FastifyInstance } from 'fastify';
import { budgetWriteSchema, reviewBudgetMonth } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { audit } from '../lib/audit.js';
import { asMoney, serialize } from '../lib/serialize.js';
import { buildBudgetSnapshots, currentMonth, withCoreBudgetTabs } from '../services/analytics.js';
import { buildBudgetOverview } from '../services/budget-overview.js';

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

async function maybeAlert(userId: string, categoryId: string) {
  const snapshots = await buildBudgetSnapshots(userId, currentMonth());
  for (const snapshot of snapshots) {
    if (snapshot.categoryId !== categoryId) continue;
    if (snapshot.status === 'healthy' || snapshot.status === 'watch') continue;
    const title = `${snapshot.categoryName} is ${snapshot.status.replace('_', ' ')}`;
    const body = `Spent ${snapshot.spent} of ${snapshot.limitAmount}. Projected month-end is ${snapshot.projectedMonthEnd}.`;
    const duplicate = await prisma.notification.findFirst({
      where: { userId, type: 'budget', title, body, readAt: null },
    });
    if (duplicate) continue;
    await prisma.notification.create({
      data: {
        userId,
        type: 'budget',
        title,
        body,
        severity: snapshot.status === 'over' ? 'warning' : 'info',
      },
    });
  }
}

export async function budgetRoutes(app: FastifyInstance) {
  app.get('/budgets', async (request) => {
    const month = (request.query as { month?: string }).month ?? currentMonth();
    const user = await prisma.user.findUniqueOrThrow({ where: { id: request.user.id } });
    const snapshots = withCoreBudgetTabs(
      await buildBudgetSnapshots(request.user.id, month),
      month,
      asMoney(user.rentAmount),
    );
    const rows = await prisma.budget.findMany({
      where: { userId: request.user.id, month },
      include: { category: true },
    });
    return { month, budgets: serialize(rows), snapshots, review: reviewBudgetMonth(snapshots) };
  });

  app.get('/budgets/overview', async (request) => {
    const requested = (request.query as { month?: string }).month;
    const month = requested && monthPattern.test(requested) ? requested : currentMonth();
    return buildBudgetOverview(request.user.id, month);
  });

  app.post('/budgets/copy', async (request, reply) => {
    const { fromMonth, toMonth } = request.body as { fromMonth?: string; toMonth?: string };
    if (!fromMonth || !toMonth || !monthPattern.test(fromMonth) || !monthPattern.test(toMonth) || fromMonth === toMonth) {
      return reply.code(400).send({ error: 'Provide two different months as YYYY-MM' });
    }
    const [source, existing] = await Promise.all([
      prisma.budget.findMany({
        where: {
          userId: request.user.id,
          month: fromMonth,
          limitAmount: { gt: 0 },
          category: { isArchived: false },
        },
      }),
      prisma.budget.findMany({
        where: { userId: request.user.id, month: toMonth },
        select: { categoryId: true },
      }),
    ]);
    const have = new Set(existing.map((item) => item.categoryId));
    const toCopy = source.filter((item) => !have.has(item.categoryId));
    if (toCopy.length > 0) {
      await prisma.budget.createMany({
        data: toCopy.map((item) => ({
          userId: request.user.id,
          categoryId: item.categoryId,
          month: toMonth,
          limitAmount: item.limitAmount,
          alertThreshold: item.alertThreshold,
        })),
      });
    }
    await audit({
      userId: request.user.id,
      eventType: 'budget.copy',
      entityType: 'budget',
      entityId: toMonth,
      metadata: { fromMonth, toMonth, copied: toCopy.length },
    });
    return { copied: toCopy.length, skipped: source.length - toCopy.length };
  });

  app.post('/budgets', async (request, reply) => {
    const body = budgetWriteSchema.parse(request.body);
    if (Number(body.limitAmount) < 0) return reply.code(400).send({ error: 'Budget cannot be negative' });
    if (Number(body.limitAmount) === 0) {
      await prisma.budget.deleteMany({
        where: { userId: request.user.id, categoryId: body.categoryId, month: body.month },
      });
      return { removed: true };
    }
    const row = await prisma.budget.upsert({
      where: {
        userId_categoryId_month: {
          userId: request.user.id,
          categoryId: body.categoryId,
          month: body.month,
        },
      },
      update: { limitAmount: body.limitAmount, alertThreshold: body.alertThreshold ?? 0.8 },
      create: {
        userId: request.user.id,
        categoryId: body.categoryId,
        month: body.month,
        limitAmount: body.limitAmount,
        alertThreshold: body.alertThreshold ?? 0.8,
      },
    });
    await maybeAlert(request.user.id, body.categoryId);
    await audit({
      userId: request.user.id,
      eventType: 'budget.upsert',
      entityType: 'budget',
      entityId: row.id,
    });
    return serialize(row);
  });

  app.patch('/budgets/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.budget.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Budget not found' });
    const body = budgetWriteSchema.partial().parse(request.body);
    const row = await prisma.budget.update({
      where: { id },
      data: {
        limitAmount: body.limitAmount,
        alertThreshold: body.alertThreshold,
        month: body.month,
      },
    });
    return serialize(row);
  });

  app.delete('/budgets/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.budget.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Budget not found' });
    await prisma.budget.delete({ where: { id } });
    return { ok: true };
  });
}
