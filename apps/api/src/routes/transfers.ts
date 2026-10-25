import type { FastifyInstance } from 'fastify';
import {
  deriveDestinationAmount,
  mergeIndiaMoney,
  monthBounds,
  summarizeTransfers,
  transferWriteSchema,
} from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { audit } from '../lib/audit.js';
import { asMoney, parseDate, serialize } from '../lib/serialize.js';
import { currentMonth } from '../services/analytics.js';
import { applyInternalTransferMatches } from '../services/internal-transfers.js';

export async function transferRoutes(app: FastifyInstance) {
  app.get('/transfers', async (request) => {
    const internal = await applyInternalTransferMatches(request.user.id);
    const [rows, indiaTx] = await Promise.all([
      prisma.transfer.findMany({
        where: { userId: request.user.id },
        include: { account: true },
        orderBy: { transferDate: 'desc' },
      }),
      prisma.transaction.findMany({
        where: { userId: request.user.id, category: { name: 'Money sent to India' } },
        include: { account: true },
        orderBy: { transactionDate: 'desc' },
      }),
    ]);
    const month = currentMonth();
    const year = month.slice(0, 4);
    const mapped = mergeIndiaMoney({
      transfers: rows.map((item) => ({
        transferType: item.transferType,
        amount: asMoney(item.amount),
        destinationAmount: item.destinationAmount ? asMoney(item.destinationAmount) : null,
        fee: item.fee ? asMoney(item.fee) : null,
        transferDate: item.transferDate,
      })),
      categorized: indiaTx.map((item) => ({
        amount: asMoney(item.amount),
        date: item.transactionDate,
      })),
    });
    const fromBank = indiaTx.map((item) => ({
      id: item.id,
      source: 'transaction',
      amount: asMoney(item.amount),
      destinationAmount: null,
      provider: item.merchant,
      transferDate: item.transactionDate,
      account: item.account,
    }));
    const fromManual = rows.map((item) => ({
      id: item.id,
      source: 'transfer',
      amount: asMoney(item.amount),
      destinationAmount: item.destinationAmount ? asMoney(item.destinationAmount) : null,
      provider: item.provider,
      transferDate: item.transferDate,
      account: item.account,
    }));
    return {
      transfers: [...fromBank, ...fromManual].sort(
        (a, b) => new Date(b.transferDate).getTime() - new Date(a.transferDate).getTime(),
      ),
      internal: internal.map((item) => ({
        outId: item.outId,
        inId: item.inId,
        amount: item.amount,
        fromBank: item.fromBank,
        toBank: item.toBank,
        outDate: item.outDate.toISOString(),
        inDate: item.inDate.toISOString(),
      })),
      monthly: summarizeTransfers(mapped, monthBounds(month)),
      yearly: summarizeTransfers(mapped, {
        start: new Date(`${year}-01-01T00:00:00.000Z`),
        end: new Date(`${year}-12-31T23:59:59.999Z`),
      }),
      lifetime: summarizeTransfers(mapped),
    };
  });

  app.post('/transfers', async (request, reply) => {
    const body = transferWriteSchema.parse(request.body);
    const account = await prisma.account.findFirst({
      where: { id: body.accountId, userId: request.user.id },
    });
    if (!account) return reply.code(404).send({ error: 'Account not found' });
    const destinationAmount = deriveDestinationAmount({
      amount: String(body.amount),
      exchangeRate: body.exchangeRate ? String(body.exchangeRate) : null,
      destinationAmount: body.destinationAmount ? String(body.destinationAmount) : null,
    });
    const row = await prisma.transfer.create({
      data: {
        userId: request.user.id,
        accountId: body.accountId,
        transferType: body.transferType,
        amount: body.amount,
        currency: body.currency,
        destinationCurrency: body.destinationCurrency ?? 'INR',
        exchangeRate: body.exchangeRate,
        destinationAmount,
        fee: body.fee,
        provider: body.provider,
        transferDate: parseDate(body.transferDate),
        notes: body.notes,
      },
    });
    await audit({
      userId: request.user.id,
      eventType: 'transfer.create',
      entityType: 'transfer',
      entityId: row.id,
    });
    return serialize(row);
  });
}
