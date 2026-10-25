import type { FastifyInstance } from 'fastify';
import { budgetWriteSchema, reviewBudgetMonth } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { audit } from '../lib/audit.js';
import { asMoney, serialize } from '../lib/serialize.js';
import { buildBudgetSnapshots, currentMonth, withCoreBudgetTabs } from '../services/analytics.js';

async function maybeAlert(userId: string) {
  const snapshots = await buildBudgetSnapshots(userId, currentMonth());
  for (const snapshot of snapshots) {
    if (snapshot.status === 'healthy' || snapshot.status === 'watch') continue;
    await prisma.notification.create({
      data: {
        userId,
        type: 'budget',
        title: `${snapshot.categoryName} is ${snapshot.status.replace('_', ' ')}`,
        body: `Spent ${snapshot.spent} of ${snapshot.limitAmount}. Projected month-end is ${snapshot.projectedMonthEnd}.`,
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

  app.post('/budgets', async (request) => {
    const body = budgetWriteSchema.parse(request.body);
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
    await maybeAlert(request.user.id);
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
