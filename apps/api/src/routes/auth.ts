import type { FastifyInstance } from 'fastify';
import { loginSchema, registerSchema } from '@finance-os/shared';
import {
  authenticateRequest,
  clearAuthCookies,
  hashPassword,
  issueRefreshToken,
  setAuthCookies,
  signAccessToken,
  verifyPassword,
} from '../auth.js';
import { prisma } from '../prisma.js';
import { ensureDefaultCategories } from '../services/categories.js';

export async function authRoutes(app: FastifyInstance) {
  app.post('/auth/register', async (request, reply) => {
    const body = registerSchema.parse(request.body);
    const existing = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (existing) {
      return reply.code(409).send({ error: 'An account with that email already exists' });
    }
    const user = await prisma.user.create({
      data: {
        email: body.email.toLowerCase(),
        displayName: body.displayName,
        passwordHash: await hashPassword(body.password),
      },
    });
    await ensureDefaultCategories();
    const accessToken = signAccessToken({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
    });
    const refreshToken = await issueRefreshToken(user.id);
    setAuthCookies(reply, accessToken, refreshToken);
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      accessToken,
      refreshToken,
    };
  });

  app.post('/auth/login', async (request, reply) => {
    const body = loginSchema.parse(request.body);
    const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      return reply.code(401).send({ error: 'Invalid email or password' });
    }
    const accessToken = signAccessToken({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
    });
    const refreshToken = await issueRefreshToken(user.id);
    setAuthCookies(reply, accessToken, refreshToken);
    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
      accessToken,
      refreshToken,
    };
  });

  app.post('/auth/logout', async (request, reply) => {
    clearAuthCookies(reply);
    return { ok: true };
  });

  app.get('/auth/me', async (request) => {
    const user = await authenticateRequest(request);
    const record = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return {
      id: record.id,
      email: record.email,
      displayName: record.displayName,
      rentAmount: record.rentAmount.toFixed(2),
    };
  });
}
