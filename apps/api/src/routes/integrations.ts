import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { env } from '../env.js';
import { bankProvider } from '../providers/bank.js';
import {
  completePlaidLink,
  connectPlaidSandbox,
  disconnectBankConnection,
  listBankConnections,
  plaidStatus,
  startPlaidLink,
  syncBankConnection,
} from '../services/bank-sync.js';

const plaidExchangeSchema = z.object({
  publicToken: z.string().min(10),
  institution: z
    .object({
      name: z.string().min(1).max(120).optional(),
      institutionId: z.string().min(1).max(80).optional(),
    })
    .optional(),
});

export async function integrationRoutes(app: FastifyInstance) {
  app.get('/integrations', async (request) => {
    const connections = await listBankConnections(request.user.id);
    const status = plaidStatus();
    return {
      providers: [
        {
          id: 'plaid',
          name: 'Plaid',
          status,
          products: ['transactions'],
          environment: env.plaidEnv,
          note:
            status !== 'ready'
              ? 'Add PLAID_CLIENT_ID and PLAID_SECRET to the API environment, then restart.'
              : env.plaidEnv === 'production'
                ? 'Production is on. Connect bank opens Plaid Link so you can sign in at your bank. This app never sees the password.'
                : 'Sandbox mode. Connect bank imports Plaid test data, not your real bank.',
          connections,
        },
      ],
    };
  });

  app.post('/integrations/plaid/link-token', async (request) => {
    return startPlaidLink(request.user.id);
  });

  app.post('/integrations/plaid/sandbox', async (request) => {
    return connectPlaidSandbox(request.user.id);
  });

  app.post('/integrations/plaid/exchange', async (request) => {
    const body = plaidExchangeSchema.parse(request.body);
    return completePlaidLink(request.user.id, body.publicToken, body.institution);
  });

  app.post('/integrations/plaid/:connectionId/sync', async (request) => {
    const { connectionId } = request.params as { connectionId: string };
    return syncBankConnection(request.user.id, connectionId);
  });

  app.delete('/integrations/plaid/:connectionId', async (request) => {
    const { connectionId } = request.params as { connectionId: string };
    return disconnectBankConnection(request.user.id, connectionId);
  });

  app.post('/integrations/:provider/connect', async (request) => {
    const { provider } = request.params as { provider: string };
    if (provider !== 'bank') {
      throw Object.assign(new Error('Unknown provider'), { statusCode: 404 });
    }
    return bankProvider.connectAccount(request.user.id);
  });

  app.post('/integrations/:provider/sync', async () => {
    throw Object.assign(new Error('Use /integrations/plaid/:connectionId/sync'), { statusCode: 501 });
  });

  app.delete('/integrations/:provider/:connectionId', async (request) => {
    const { provider, connectionId } = request.params as { provider: string; connectionId: string };
    if (provider === 'plaid') {
      return disconnectBankConnection(request.user.id, connectionId);
    }
    return bankProvider.disconnect(connectionId);
  });
}
