import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from './env.js';
import { prisma } from './prisma.js';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signAccessToken(user: AuthUser): string {
  return jwt.sign({ sub: user.id, email: user.email }, env.jwtAccessSecret, { expiresIn: '15m' });
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function issueRefreshToken(userId: string): Promise<string> {
  const token = randomBytes(48).toString('hex');
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });
  return token;
}

export function setAuthCookies(reply: FastifyReply, accessToken: string, refreshToken: string) {
  const secure = env.nodeEnv === 'production';
  reply.setCookie('access_token', accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 15 * 60,
  });
  reply.setCookie('refresh_token', refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
  });
}

export function clearAuthCookies(reply: FastifyReply) {
  reply.clearCookie('access_token', { path: '/' });
  reply.clearCookie('refresh_token', { path: '/' });
}

export async function authenticateRequest(request: FastifyRequest): Promise<AuthUser> {
  const header = request.headers.authorization;
  const bearer = header?.startsWith('Bearer ') ? header.slice(7) : null;
  const cookieToken = request.cookies.access_token;
  const token = bearer ?? cookieToken;
  if (!token) {
    throw Object.assign(new Error('Authentication required'), { statusCode: 401 });
  }
  try {
    const payload = jwt.verify(token, env.jwtAccessSecret) as { sub: string; email: string };
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) throw new Error('missing');
    return { id: user.id, email: user.email, displayName: user.displayName };
  } catch {
    throw Object.assign(new Error('Invalid or expired token'), { statusCode: 401 });
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser;
  }
}
