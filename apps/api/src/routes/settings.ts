import type { FastifyInstance } from 'fastify';
import { settingsWriteSchema } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { audit } from '../lib/audit.js';

async function loadTaxFields(userId: string) {
  const taxRow = await prisma.$queryRaw<Array<{ tax_state: string | null; tax_state_rate: unknown }>>`
    SELECT tax_state, tax_state_rate FROM users WHERE id = ${userId}
  `;
  const taxState = taxRow[0]?.tax_state ?? null;
  const rawRate = taxRow[0]?.tax_state_rate;
  return {
    taxState,
    taxStateRate: rawRate == null ? null : Number(rawRate),
  };
}

function settingsPayload(
  user: {
    displayName: string;
    email: string;
    rentAmount: { toFixed: (digits: number) => string };
    categorizationThreshold: { toString: () => string } | number;
  },
  tax: { taxState: string | null; taxStateRate: number | null },
) {
  return {
    displayName: user.displayName,
    email: user.email,
    rentAmount: user.rentAmount.toFixed(2),
    categorizationThreshold: Number(user.categorizationThreshold),
    taxState: tax.taxState,
    taxStateRate: tax.taxStateRate,
  };
}

export async function settingsRoutes(app: FastifyInstance) {
  app.get('/settings', async (request) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: request.user.id } });
    return settingsPayload(user, await loadTaxFields(user.id));
  });

  app.patch('/settings', async (request) => {
    const body = settingsWriteSchema.parse(request.body);
    let taxStateRate = body.taxStateRate as number | null | undefined;
    if (taxStateRate != null && taxStateRate > 1) taxStateRate = taxStateRate / 100;
    const user = await prisma.user.update({
      where: { id: request.user.id },
      data: {
        displayName: body.displayName,
        rentAmount: body.rentAmount,
        categorizationThreshold: body.categorizationThreshold,
      },
    });
    if (body.taxState !== undefined || body.taxStateRate !== undefined) {
      const current = await loadTaxFields(user.id);
      const nextState =
        body.taxState !== undefined ? (body.taxState === '' ? null : body.taxState.toUpperCase()) : current.taxState;
      const nextRate = body.taxStateRate !== undefined ? (taxStateRate ?? null) : current.taxStateRate;
      await prisma.$executeRaw`
        UPDATE users
        SET tax_state = ${nextState},
            tax_state_rate = ${nextRate}
        WHERE id = ${user.id}
      `;
    }
    await audit({
      userId: request.user.id,
      eventType: 'settings.update',
      entityType: 'user',
      entityId: user.id,
    });
    return settingsPayload(user, await loadTaxFields(user.id));
  });
}
