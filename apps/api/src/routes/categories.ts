import type { FastifyInstance } from 'fastify';
import { categoryWriteSchema } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { allVisibleCategories } from '../services/categories.js';
import { audit } from '../lib/audit.js';

export async function categoryRoutes(app: FastifyInstance) {
  app.get('/categories', async (request) => {
    return allVisibleCategories(request.user.id);
  });

  app.post('/categories', async (request, reply) => {
    const body = categoryWriteSchema.parse(request.body);
    const name = body.name.trim();
    const same = await prisma.category.findMany({
      where: {
        OR: [{ userId: null }, { userId: request.user.id }],
        name: { equals: name, mode: 'insensitive' },
      },
    });
    if (same.some((item) => !item.isArchived)) {
      return reply.code(409).send({ error: `A category named "${name}" already exists` });
    }
    const archived = same.find((item) => item.userId === request.user.id);
    if (archived) {
      return prisma.category.update({ where: { id: archived.id }, data: { isArchived: false } });
    }
    const row = await prisma.category.create({
      data: {
        userId: request.user.id,
        name,
        parentId: body.parentId,
        icon: body.icon,
      },
    });
    await audit({
      userId: request.user.id,
      eventType: 'category.create',
      entityType: 'category',
      entityId: row.id,
    });
    return row;
  });

  app.patch('/categories/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.category.findFirst({
      where: { id, OR: [{ userId: request.user.id }, { userId: null }] },
    });
    if (!existing) return reply.code(404).send({ error: 'Category not found' });
    const body = categoryWriteSchema.partial().parse(request.body);
    if (body.name && existing.userId === request.user.id) {
      const taken = await prisma.category.findFirst({
        where: {
          id: { not: id },
          OR: [{ userId: null }, { userId: request.user.id }],
          isArchived: false,
          name: { equals: body.name.trim(), mode: 'insensitive' },
        },
      });
      if (taken) return reply.code(409).send({ error: `A category named "${body.name.trim()}" already exists` });
      body.name = body.name.trim();
    }
    if (existing.userId === null && body.name) {
      const row = await prisma.category.create({
        data: {
          userId: request.user.id,
          name: body.name,
          parentId: body.parentId ?? existing.parentId,
          icon: body.icon ?? existing.icon,
          isArchived: body.isArchived ?? false,
        },
      });
      return row;
    }
    const row = await prisma.category.update({
      where: { id },
      data: {
        name: body.name,
        parentId: body.parentId,
        icon: body.icon,
        isArchived: body.isArchived,
      },
    });
    return row;
  });

  app.delete('/categories/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const reassignToId = (request.query as { reassignToId?: string }).reassignToId;
    const existing = await prisma.category.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Category not found or not owned by you' });
    if (reassignToId) {
      await prisma.transaction.updateMany({
        where: { userId: request.user.id, categoryId: id },
        data: { categoryId: reassignToId },
      });
    }
    await prisma.category.update({ where: { id }, data: { isArchived: true } });
    await prisma.budget.deleteMany({ where: { userId: request.user.id, categoryId: id } });
    await audit({
      userId: request.user.id,
      eventType: 'category.archive',
      entityType: 'category',
      entityId: id,
      metadata: { reassignToId },
    });
    return { ok: true };
  });
}
