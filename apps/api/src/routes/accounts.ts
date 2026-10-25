import type { FastifyInstance } from 'fastify';
import { accountWriteSchema } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { audit } from '../lib/audit.js';
import { serialize } from '../lib/serialize.js';

export async function accountRoutes(app: FastifyInstance) {
  app.get('/accounts', async (request) => {
    const rows = await prisma.account.findMany({
      where: { userId: request.user.id, connectionStatus: { not: 'disconnected' } },
      include: { institution: true },
      orderBy: { name: 'asc' },
    });
    return serialize(rows);
  });

  app.get('/accounts/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = await prisma.account.findFirst({
      where: { id, userId: request.user.id },
      include: { institution: true },
    });
    if (!row) return reply.code(404).send({ error: 'Account not found' });
    return serialize(row);
  });

  app.post('/accounts', async (request) => {
    const body = accountWriteSchema.parse(request.body);
    let institutionId: string | undefined;
    if (body.institutionName) {
      const institution = await prisma.institution.upsert({
        where: { provider_externalInstitutionId: { provider: 'manual', externalInstitutionId: body.institutionName } },
        update: {},
        create: { name: body.institutionName, provider: 'manual', externalInstitutionId: body.institutionName },
      });
      institutionId = institution.id;
    }
    const row = await prisma.account.create({
      data: {
        userId: request.user.id,
        institutionId,
        name: body.name,
        type: body.type,
        currency: body.currency,
        currentBalance: body.currentBalance,
        availableBalance: body.availableBalance ?? body.currentBalance,
        connectionStatus: body.connectionStatus ?? 'manual',
      },
    });
    await audit({
      userId: request.user.id,
      eventType: 'account.create',
      entityType: 'account',
      entityId: row.id,
    });
    return serialize(row);
  });

  app.patch('/accounts/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.account.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Account not found' });
    const body = accountWriteSchema.partial().parse(request.body);
    const row = await prisma.account.update({
      where: { id },
      data: {
        name: body.name,
        type: body.type,
        currency: body.currency,
        currentBalance: body.currentBalance,
        availableBalance: body.availableBalance,
      },
    });
    await audit({
      userId: request.user.id,
      eventType: 'account.update',
      entityType: 'account',
      entityId: row.id,
    });
    return serialize(row);
  });

  app.delete('/accounts/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.account.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Account not found' });
    await prisma.account.delete({ where: { id } });
    await audit({
      userId: request.user.id,
      eventType: 'account.delete',
      entityType: 'account',
      entityId: id,
    });
    return { ok: true };
  });
}
