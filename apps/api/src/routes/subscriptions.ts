import type { FastifyInstance } from 'fastify';
import { subscriptionPatchSchema } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { serialize } from '../lib/serialize.js';
import { refreshDetectedSubscriptions, confirmSubscriptionAsBill, applyConfirmedSubscriptionsToBills } from '../services/subscriptions.js';
import { parseDate } from '../lib/serialize.js';

export async function subscriptionRoutes(app: FastifyInstance) {
  app.get('/subscriptions', async (request) => {
    await refreshDetectedSubscriptions(request.user.id);
    await applyConfirmedSubscriptionsToBills(request.user.id);
    return serialize(
      await prisma.subscription.findMany({
        where: { userId: request.user.id },
        include: { category: true, account: true },
        orderBy: { createdAt: 'desc' },
      }),
    );
  });

  app.post('/subscriptions/:id/confirm', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = await confirmSubscriptionAsBill(request.user.id, id);
    if (!row) return reply.code(404).send({ error: 'Subscription not found' });
    return serialize(row);
  });

  app.patch('/subscriptions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.subscription.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Subscription not found' });
    const body = subscriptionPatchSchema.parse(request.body);
    const row = await prisma.subscription.update({
      where: { id },
      data: {
        name: body.name,
        amount: body.amount,
        frequency: body.frequency,
        nextExpectedDate: body.nextExpectedDate ? parseDate(body.nextExpectedDate) : undefined,
        categoryId: body.categoryId,
        status: body.status,
      },
    });
    return serialize(row);
  });
}
