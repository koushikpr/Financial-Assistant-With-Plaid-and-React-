import type { FastifyInstance } from 'fastify';
import { wishlistWriteSchema } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { audit } from '../lib/audit.js';
import { parseDate, serialize } from '../lib/serialize.js';
import { affordabilityForItem } from '../services/analytics.js';

export async function wishlistRoutes(app: FastifyInstance) {
  app.get('/wishlist', async (request) => {
    return serialize(
      await prisma.wishlistItem.findMany({
        where: { userId: request.user.id },
        orderBy: { createdAt: 'desc' },
      }),
    );
  });

  app.post('/wishlist', async (request) => {
    const body = wishlistWriteSchema.parse(request.body);
    const row = await prisma.wishlistItem.create({
      data: {
        userId: request.user.id,
        name: body.name,
        price: body.price,
        currency: body.currency,
        category: body.category,
        priority: body.priority,
        desiredDate: body.desiredDate ? parseDate(body.desiredDate) : null,
        notes: body.notes,
        status: body.status ?? 'planned',
      },
    });
    await audit({
      userId: request.user.id,
      eventType: 'wishlist.create',
      entityType: 'wishlist_item',
      entityId: row.id,
    });
    return serialize(row);
  });

  app.patch('/wishlist/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.wishlistItem.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Wishlist item not found' });
    const body = wishlistWriteSchema.partial().parse(request.body);
    const row = await prisma.wishlistItem.update({
      where: { id },
      data: {
        name: body.name,
        price: body.price,
        category: body.category,
        priority: body.priority,
        desiredDate: body.desiredDate ? parseDate(body.desiredDate) : undefined,
        notes: body.notes,
        status: body.status,
      },
    });
    return serialize(row);
  });

  app.delete('/wishlist/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.wishlistItem.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Wishlist item not found' });
    await prisma.wishlistItem.delete({ where: { id } });
    return { ok: true };
  });

  app.get('/wishlist/:id/affordability', async (request) => {
    const { id } = request.params as { id: string };
    return affordabilityForItem(request.user.id, id);
  });
}
