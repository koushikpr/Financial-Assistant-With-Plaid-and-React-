import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import { ZodError } from 'zod';
import { authenticateRequest } from './auth.js';
import { env } from './env.js';
import { accountRoutes } from './routes/accounts.js';
import { analyticsRoutes } from './routes/analytics.js';
import { aiRoutes } from './routes/ai.js';
import { authRoutes } from './routes/auth.js';
import { budgetRoutes } from './routes/budgets.js';
import { categoryRoutes } from './routes/categories.js';
import { integrationRoutes } from './routes/integrations.js';
import { savingsRoutes } from './routes/savings.js';
import { settingsRoutes } from './routes/settings.js';
import { subscriptionRoutes } from './routes/subscriptions.js';
import { transactionRoutes } from './routes/transactions.js';
import { transferRoutes } from './routes/transfers.js';
import { wishlistRoutes } from './routes/wishlist.js';

const PUBLIC_PATHS = new Set(['/health', '/auth/register', '/auth/login', '/auth/logout']);

export async function buildApp() {
  const app = Fastify({
    logger: env.nodeEnv !== 'test',
  });

  await app.register(cors, {
    origin: env.nodeEnv === 'production' ? [env.corsOrigin] : true,
    credentials: true,
  });
  await app.register(cookie, { secret: env.cookieSecret });
  await app.register(multipart, { limits: { fileSize: 2_000_000 } });
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    allowList: (req) => req.url === '/health',
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({ error: 'Validation failed', details: error.flatten() });
    }
    const err = error as { statusCode?: number; message?: string };
    const status = err.statusCode ?? 500;
    request.log.error(error);
    return reply.code(status).send({ error: err.message ?? 'Unexpected error' });
  });

  app.get('/health', async () => ({ ok: true }));

  app.addHook('preHandler', async (request) => {
    const path = request.url.split('?')[0] ?? '';
    if (PUBLIC_PATHS.has(path) || path === '/health') return;
    if (path.startsWith('/auth/register') || path.startsWith('/auth/login')) return;
    request.user = await authenticateRequest(request);
  });

  await app.register(authRoutes);
  await app.register(accountRoutes);
  await app.register(transactionRoutes);
  await app.register(categoryRoutes);
  await app.register(budgetRoutes);
  await app.register(savingsRoutes);
  await app.register(wishlistRoutes);
  await app.register(subscriptionRoutes);
  await app.register(transferRoutes);
  await app.register(aiRoutes);
  await app.register(analyticsRoutes);
  await app.register(settingsRoutes);
  await app.register(integrationRoutes);

  return app;
}
