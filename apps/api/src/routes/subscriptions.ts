import type { FastifyInstance } from 'fastify';
import { subscriptionPatchSchema } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { serialize } from '../lib/serialize.js';
import {
  refreshDetectedSubscriptions,
  confirmSubscription,
  syncConfirmedSubscriptionCharges,
  listSubscriptionsWithReview,
  removeDetectedDuplicates,
} from '../services/subscriptions.js';
import { parseDate } from '../lib/serialize.js';

export async function subscriptionRoutes(app: FastifyInstance) {
  app.get('/subscriptions', async (request) => {
    await refreshDetectedSubscriptions(request.user.id);
    await syncConfirmedSubscriptionCharges(request.user.id);
    return serialize(await listSubscriptionsWithReview(request.user.id));
  });

  app.post('/subscriptions/:id/confirm', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = await confirmSubscription(request.user.id, id);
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
        // Answering a question, or cancelling, starts a fresh clock for the next question.
        reviewedAt: body.reviewed || (body.status === 'cancelled' && existing.status !== 'cancelled') ? new Date() : undefined,
      },
    });
    if (row.status === 'confirmed') await syncConfirmedSubscriptionCharges(request.user.id);
    if (body.amount !== undefined) {
      await removeDetectedDuplicates(request.user.id, {
        id: row.id,
        merchant: row.merchant,
        accountId: row.accountId,
        amount: row.amount.toFixed(2),
      });
    }
    return serialize(row);
  });
}
