import { prisma } from '../prisma.js';
import { asMoney } from '../lib/serialize.js';

function fingerprint(row: {
  merchant: string;
  amount: { toString(): string } | string;
  transactionDate: Date;
  transactionType: string;
}) {
  const date =
    row.transactionDate instanceof Date
      ? row.transactionDate.toISOString().slice(0, 10)
      : String(row.transactionDate).slice(0, 10);
  return `${row.merchant.trim().toLowerCase()}|${asMoney(row.amount.toString())}|${date}|${row.transactionType}`;
}

function keepScore(row: { categorizationStatus: string; categoryId: string | null }) {
  if (row.categorizationStatus === 'confirmed') return 3;
  if (row.categoryId) return 2;
  return 1;
}

export async function resolveSyncedAccount(input: {
  userId: string;
  connectionId: string;
  institutionId: string;
  name: string;
  type: 'checking' | 'savings' | 'credit' | 'other';
  currency: string;
  currentBalance: string;
  availableBalance: string | null;
  externalAccountId: string;
}) {
  const byExternal = await prisma.account.findFirst({
    where: { userId: input.userId, externalAccountId: input.externalAccountId },
  });
  const byIdentity = byExternal
    ? null
    : await prisma.account.findFirst({
        where: {
          userId: input.userId,
          name: input.name,
          type: input.type,
        },
        orderBy: [{ connectionStatus: 'asc' }, { updatedAt: 'desc' }],
      });
  const existing = byExternal ?? byIdentity;
  const data = {
    name: input.name,
    type: input.type,
    currency: input.currency,
    currentBalance: input.currentBalance,
    availableBalance: input.availableBalance,
    institutionId: input.institutionId,
    bankConnectionId: input.connectionId,
    externalAccountId: input.externalAccountId,
    connectionStatus: 'connected' as const,
    lastSyncedAt: new Date(),
  };
  if (existing) {
    return prisma.account.update({ where: { id: existing.id }, data });
  }
  return prisma.account.create({
    data: {
      userId: input.userId,
      ...data,
    },
  });
}

export async function bankTransactionExists(input: {
  userId: string;
  merchant: string;
  amount: string;
  date: Date;
  transactionType: string;
}) {
  const match = await prisma.transaction.findFirst({
    where: {
      userId: input.userId,
      merchant: input.merchant,
      amount: input.amount,
      transactionDate: input.date,
      transactionType: input.transactionType as never,
      source: 'bank',
    },
    select: { id: true },
  });
  return Boolean(match);
}

export async function dedupeUserBankData(
  userId: string,
  options?: { keepConnectionId?: string },
) {
  const accounts = await prisma.account.findMany({
    where: { userId, OR: [{ externalAccountId: { not: null } }, { bankConnectionId: { not: null } }] },
    orderBy: [{ lastSyncedAt: 'desc' }, { updatedAt: 'desc' }],
  });
  const groups = new Map<string, typeof accounts>();
  for (const account of accounts) {
    const key = `${account.name.trim().toLowerCase()}|${account.type}`;
    const list = groups.get(key) ?? [];
    list.push(account);
    groups.set(key, list);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const survivor =
      group.find((item) => item.connectionStatus === 'connected') ?? group[0];
    if (!survivor) continue;
    for (const extra of group.filter((item) => item.id !== survivor.id)) {
      await mergeAccountInto(extra.id, survivor.id);
      await prisma.account.delete({ where: { id: extra.id } });
    }
  }

  await collapseDuplicateTransactions(userId);
  await collapseDuplicateSubscriptions(userId);

  const orphanConnections = await prisma.bankConnection.findMany({
    where: {
      userId,
      status: 'disconnected',
      accounts: { none: {} },
      ...(options?.keepConnectionId ? { id: { not: options.keepConnectionId } } : {}),
    },
  });
  for (const row of orphanConnections) {
    await prisma.bankConnection.delete({ where: { id: row.id } });
  }
}

async function mergeAccountInto(fromId: string, toId: string) {
  const moving = await prisma.transaction.findMany({ where: { accountId: fromId } });
  const kept = await prisma.transaction.findMany({ where: { accountId: toId } });
  const keys = new Set(kept.map((row) => fingerprint(row)));
  const externals = new Set(kept.map((row) => row.externalTransactionId).filter(Boolean));

  for (const row of moving) {
    const key = fingerprint(row);
    if (keys.has(key) || (row.externalTransactionId && externals.has(row.externalTransactionId))) {
      await prisma.transaction.delete({ where: { id: row.id } });
      continue;
    }
    await prisma.transaction.update({ where: { id: row.id }, data: { accountId: toId } });
    keys.add(key);
    if (row.externalTransactionId) externals.add(row.externalTransactionId);
  }

  await prisma.subscription.updateMany({ where: { accountId: fromId }, data: { accountId: toId } });
  await prisma.transfer.updateMany({ where: { accountId: fromId }, data: { accountId: toId } });
}

async function collapseDuplicateTransactions(userId: string) {
  const rows = await prisma.transaction.findMany({
    where: { userId, source: 'bank' },
    orderBy: { createdAt: 'asc' },
  });
  const best = new Map<string, (typeof rows)[number]>();
  const remove: string[] = [];
  for (const row of rows) {
    const key = `${row.accountId}|${fingerprint(row)}`;
    const current = best.get(key);
    if (!current) {
      best.set(key, row);
      continue;
    }
    if (keepScore(row) > keepScore(current)) {
      remove.push(current.id);
      best.set(key, row);
    } else {
      remove.push(row.id);
    }
  }
  if (remove.length > 0) {
    await prisma.transaction.deleteMany({ where: { id: { in: remove } } });
  }
}

async function collapseDuplicateSubscriptions(userId: string) {
  const rows = await prisma.subscription.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.merchant}|${asMoney(row.amount)}|${row.frequency}`;
    if (seen.has(key)) {
      await prisma.subscription.delete({ where: { id: row.id } });
      continue;
    }
    seen.add(key);
  }
}
