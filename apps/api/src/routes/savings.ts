import type { FastifyInstance } from 'fastify';
import { allocationAcceptSchema, savingsGoalWriteSchema } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { audit } from '../lib/audit.js';
import { parseDate, serialize } from '../lib/serialize.js';
import { currentMonth, dashboardFacts } from '../services/analytics.js';
import { bankProvider } from '../providers/bank.js';

export async function savingsRoutes(app: FastifyInstance) {
  app.get('/savings/goals', async (request) => {
    const rows = await prisma.savingsGoal.findMany({
      where: { userId: request.user.id },
      orderBy: { createdAt: 'desc' },
    });
    return serialize(rows);
  });

  app.post('/savings/goals', async (request) => {
    const body = savingsGoalWriteSchema.parse(request.body);
    const row = await prisma.savingsGoal.create({
      data: {
        userId: request.user.id,
        name: body.name,
        targetAmount: body.targetAmount,
        currentAmount: body.currentAmount ?? '0',
        targetDate: body.targetDate ? parseDate(body.targetDate) : null,
        priority: body.priority,
        monthlyTarget: body.monthlyTarget,
        status: body.status ?? 'active',
      },
    });
    await audit({
      userId: request.user.id,
      eventType: 'goal.create',
      entityType: 'savings_goal',
      entityId: row.id,
    });
    return serialize(row);
  });

  app.patch('/savings/goals/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.savingsGoal.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Goal not found' });
    const body = savingsGoalWriteSchema.partial().parse(request.body);
    const row = await prisma.savingsGoal.update({
      where: { id },
      data: {
        name: body.name,
        targetAmount: body.targetAmount,
        currentAmount: body.currentAmount,
        targetDate: body.targetDate ? parseDate(body.targetDate) : undefined,
        priority: body.priority,
        monthlyTarget: body.monthlyTarget,
        status: body.status,
      },
    });
    return serialize(row);
  });

  app.post('/savings/allocations/preview', async (request) => {
    const month = (request.body as { month?: string } | null)?.month ?? currentMonth();
    const facts = await dashboardFacts(request.user.id, month);
    return facts.allocation;
  });

  app.post('/savings/allocations', async (request) => {
    const body = allocationAcceptSchema.parse(request.body);
    const row = await prisma.allocation.create({
      data: {
        userId: request.user.id,
        amount: body.amount,
        sourceType: body.sourceType,
        sourceReferenceId: body.sourceReferenceId,
        destinationType: body.destinationType,
        destinationReferenceId: body.destinationReferenceId,
        status: 'accepted',
        reason: body.reason,
      },
    });
    if (body.destinationType === 'savings_goal' && body.destinationReferenceId) {
      const goal = await prisma.savingsGoal.findFirst({
        where: { id: body.destinationReferenceId, userId: request.user.id },
      });
      if (goal) {
        await prisma.savingsGoal.update({
          where: { id: goal.id },
          data: { currentAmount: goal.currentAmount.plus(body.amount) },
        });
      }
    }
    await audit({
      userId: request.user.id,
      eventType: 'allocation.accept',
      entityType: 'allocation',
      entityId: row.id,
      metadata: { bankMovement: false },
    });
    void bankProvider;
    return serialize(row);
  });
}
