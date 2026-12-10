import type { FastifyInstance } from 'fastify';
import {
  confirmCategorySchema,
  monthBounds,
  monthKey,
  plannerKeys,
  transactionWriteSchema,
} from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { audit } from '../lib/audit.js';
import { parseDate, serialize } from '../lib/serialize.js';
import { aiProvider } from '../providers/ai.js';
import {
  autoCategorizeWithAi,
  categorizeAndApply,
  learnMerchantRule,
  recategorizeUnconfirmed,
} from '../services/categorize.js';
import { parseTransactionCsv } from '../services/csv.js';
import { refreshDetectedSubscriptions } from '../services/subscriptions.js';
import { applyCreditCardPayments } from '../services/internal-transfers.js';

export async function transactionRoutes(app: FastifyInstance) {
  app.get('/transactions', async (request) => {
    const query = request.query as {
      month?: string;
      range?: 'monthly' | 'quarterly' | 'yearly';
      category?: string;
      type?: string;
      accountIds?: string;
      needsClarification?: string;
    };
    const where: Record<string, unknown> = { userId: request.user.id };
    const and: Record<string, unknown>[] = [];
    if (query.needsClarification === 'true') {
      where.categorizationStatus = 'needs_clarification';
    }
    const accountIds = query.accountIds
      ?.split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (accountIds?.length) {
      and.push({ accountId: { in: accountIds } });
    }
    const month = query.month ?? monthKey(new Date());
    const range = query.range ?? (query.month ? 'monthly' : 'yearly');
    if (month) {
      const keys = range !== 'monthly' ? plannerKeys(month, range) : [month];
      const start = monthBounds(keys[0] ?? month).start;
      const end = monthBounds(keys[keys.length - 1] ?? month).end;
      and.push({ transactionDate: { gte: start, lte: end } });
    }
    if (query.type === 'income' || query.type === 'expense' || query.type === 'refund') {
      and.push({ transactionType: query.type });
    }
    if (query.category === 'Uncategorized') {
      and.push({ categoryId: null });
    } else if (query.category) {
      and.push({ category: { is: { name: query.category } } });
    } else if (query.type === 'expense') {
      and.push({ NOT: { category: { is: { name: 'Money sent to India' } } } });
    }
    if (and.length > 0) where.AND = and;
    await applyCreditCardPayments(request.user.id);
    await recategorizeUnconfirmed(request.user.id);
    const rows = await prisma.transaction.findMany({
      where,
      include: { category: true, account: true },
      orderBy: { transactionDate: 'desc' },
    });
    return serialize(rows);
  });

  app.get('/transactions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = await prisma.transaction.findFirst({
      where: { id, userId: request.user.id },
      include: { category: true, account: true },
    });
    if (!row) return reply.code(404).send({ error: 'Transaction not found' });
    return serialize(row);
  });

  app.post('/transactions', async (request, reply) => {
    const body = transactionWriteSchema.parse(request.body);
    const account = await prisma.account.findFirst({
      where: { id: body.accountId, userId: request.user.id },
    });
    if (!account) return reply.code(404).send({ error: 'Account not found' });
    const row = await prisma.transaction.create({
      data: {
        userId: request.user.id,
        accountId: body.accountId,
        merchant: body.merchant,
        description: body.description,
        amount: body.amount,
        currency: body.currency,
        transactionDate: parseDate(body.transactionDate),
        transactionType: body.transactionType,
        categoryId: body.categoryId,
        notes: body.notes,
        source: body.source ?? 'manual',
        categorizationStatus: body.categoryId ? 'confirmed' : 'unreviewed',
      },
    });
    if (!body.categoryId) {
      await categorizeAndApply({
        userId: request.user.id,
        transactionId: row.id,
        merchant: row.merchant,
        description: row.description,
        amount: row.amount.toFixed(2),
        date: row.transactionDate,
      });
    } else {
      await learnMerchantRule({
        userId: request.user.id,
        merchant: row.merchant,
        categoryId: body.categoryId,
      });
    }
    await refreshDetectedSubscriptions(request.user.id);
    await audit({
      userId: request.user.id,
      eventType: 'transaction.create',
      entityType: 'transaction',
      entityId: row.id,
    });
    const fresh = await prisma.transaction.findUniqueOrThrow({
      where: { id: row.id },
      include: { category: true, account: true },
    });
    return serialize(fresh);
  });

  app.patch('/transactions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.transaction.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Transaction not found' });
    const body = transactionWriteSchema.partial().parse(request.body);
    const row = await prisma.transaction.update({
      where: { id },
      data: {
        merchant: body.merchant,
        description: body.description,
        amount: body.amount,
        transactionDate: body.transactionDate ? parseDate(body.transactionDate) : undefined,
        transactionType: body.transactionType,
        categoryId: body.categoryId,
        notes: body.notes,
        excludeFromTax: body.excludeFromTax,
        taxWithheld: body.taxWithheld,
      },
      include: { category: true, account: true },
    });
    await audit({
      userId: request.user.id,
      eventType: 'transaction.update',
      entityType: 'transaction',
      entityId: id,
    });
    return serialize(row);
  });

  app.delete('/transactions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = await prisma.transaction.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Transaction not found' });
    await prisma.transaction.delete({ where: { id } });
    await audit({
      userId: request.user.id,
      eventType: 'transaction.delete',
      entityType: 'transaction',
      entityId: id,
    });
    return { ok: true };
  });

  app.post('/transactions/:id/confirm-category', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = confirmCategorySchema.parse(request.body);
    const existing = await prisma.transaction.findFirst({ where: { id, userId: request.user.id } });
    if (!existing) return reply.code(404).send({ error: 'Transaction not found' });
    const row = await prisma.transaction.update({
      where: { id },
      data: {
        categoryId: body.categoryId,
        categorizationStatus: 'confirmed',
        categorizationConfidence: 1,
      },
      include: { category: true, account: true },
    });
    await learnMerchantRule({
      userId: request.user.id,
      merchant: existing.merchant,
      categoryId: body.categoryId,
    });
    await audit({
      userId: request.user.id,
      eventType: 'transaction.confirm_category',
      entityType: 'transaction',
      entityId: id,
    });
    return serialize(row);
  });

  app.post('/transactions/auto-categorize', async (request, reply) => {
    if (!aiProvider.canCategorize) {
      return reply.code(409).send({
        error:
          'AI categorization is not set up. Set AI_PROVIDER=openrouter and OPENROUTER_API_KEY in apps/api/.env, then restart the API.',
      });
    }
    const result = await autoCategorizeWithAi(request.user.id);
    await audit({
      userId: request.user.id,
      eventType: 'transaction.ai_categorize',
      entityType: 'transaction',
      entityId: 'bulk',
      metadata: { provider: aiProvider.name, ...result },
    });
    return { ...result, provider: aiProvider.name };
  });

  app.post('/transactions/import', async (request, reply) => {
    const file = await request.file();
    if (!file) return reply.code(400).send({ error: 'CSV file is required' });
    if (!file.filename.toLowerCase().endsWith('.csv')) {
      return reply.code(400).send({ error: 'Only .csv files are accepted' });
    }
    const content = (await file.toBuffer()).toString('utf8');
    const parsed = parseTransactionCsv(content);
    const accounts = await prisma.account.findMany({ where: { userId: request.user.id } });
    if (!accounts.length) {
      return reply.code(400).send({ error: 'Create an account before importing transactions' });
    }
    const created: string[] = [];
    for (const row of parsed.rows) {
      const account =
        accounts.find((item) => item.name.toLowerCase() === row.accountName?.toLowerCase()) ??
        accounts[0];
      if (!account) continue;
      const type =
        row.type === 'income' || Number(row.amount) < 0
          ? row.type === 'income'
            ? 'income'
            : Number(row.amount) < 0
              ? 'expense'
              : 'expense'
          : row.type === 'refund'
            ? 'refund'
            : row.type === 'transfer'
              ? 'transfer'
              : Number(row.amount) > 0 && row.type === 'income'
                ? 'income'
                : 'expense';
      const amount = Math.abs(Number(row.amount)).toFixed(2);
      const tx = await prisma.transaction.create({
        data: {
          userId: request.user.id,
          accountId: account.id,
          merchant: row.merchant,
          description: row.description,
          amount,
          transactionDate: parseDate(row.date),
          transactionType: type === 'income' ? 'income' : type === 'refund' ? 'refund' : type === 'transfer' ? 'transfer' : 'expense',
          source: 'csv',
          externalTransactionId: `csv-${row.row}-${row.date}-${row.merchant}-${amount}`,
        },
      });
      await categorizeAndApply({
        userId: request.user.id,
        transactionId: tx.id,
        merchant: tx.merchant,
        description: tx.description,
        amount,
        date: tx.transactionDate,
      });
      created.push(tx.id);
    }
    await refreshDetectedSubscriptions(request.user.id);
    await audit({
      userId: request.user.id,
      eventType: 'transaction.import',
      entityType: 'transaction',
      entityId: created[0] ?? 'none',
      metadata: { imported: created.length, errors: parsed.errors.length },
    });
    return { imported: created.length, errors: parsed.errors };
  });
}
