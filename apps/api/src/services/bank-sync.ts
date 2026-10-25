import type { AccountType } from '@prisma/client';
import { audit } from '../lib/audit.js';
import { decryptSecret, encryptSecret } from '../lib/secrets.js';
import { parseDate, serialize } from '../lib/serialize.js';
import { mapPlaidAccount, mapPlaidTransaction } from '../providers/bank-map.js';
import { env } from '../env.js';
import {
  createPlaidLinkToken,
  createSandboxPublicToken,
  exchangePlaidPublicToken,
  fetchPlaidAccounts,
  fetchPlaidTransactionsPage,
  fetchPlaidTransactionsRange,
  isPlaidConfigured,
  removePlaidItem,
} from '../providers/plaid.js';
import { prisma } from '../prisma.js';
import { categorizeAndApply } from './categorize.js';
import { refreshDetectedSubscriptions } from './subscriptions.js';
import { applyInternalTransferMatches } from './internal-transfers.js';
import {
  bankTransactionExists,
  dedupeUserBankData,
  resolveSyncedAccount,
} from './bank-dedupe.js';

export function plaidStatus() {
  return isPlaidConfigured() ? 'ready' : 'unavailable';
}

export async function listBankConnections(userId: string) {
  const rows = await prisma.bankConnection.findMany({
    where: { userId },
    include: { accounts: { select: { id: true, name: true, type: true, currentBalance: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return serialize(
    rows
      .filter((row) => row.status === 'connected' || row.accounts.length > 0)
      .map((row) => ({
      id: row.id,
      provider: row.provider,
      status: row.status,
      institutionName: row.institutionName,
      lastSyncedAt: row.lastSyncedAt,
      accounts: row.accounts,
    })),
  );
}

export async function startPlaidLink(userId: string) {
  return createPlaidLinkToken(userId);
}

export async function connectPlaidSandbox(userId: string) {
  if (env.plaidEnv !== 'sandbox') {
    throw Object.assign(new Error('Sandbox bank connect is only available when PLAID_ENV=sandbox'), {
      statusCode: 403,
    });
  }
  const publicToken = await createSandboxPublicToken();
  return completePlaidLink(userId, publicToken, {
    name: 'First Platypus Bank',
    institutionId: 'ins_109508',
  });
}

export async function completePlaidLink(
  userId: string,
  publicToken: string,
  institution?: { name?: string; institutionId?: string },
) {
  const exchanged = await exchangePlaidPublicToken(publicToken);
  const token = encryptSecret(exchanged.accessToken);
  const stale = await prisma.bankConnection.findFirst({
    where: {
      userId,
      provider: 'plaid',
      status: 'disconnected',
      ...(institution?.name ? { institutionName: institution.name } : {}),
    },
    orderBy: { updatedAt: 'desc' },
  });
  const connection = stale
    ? await prisma.bankConnection.update({
        where: { id: stale.id },
        data: {
          externalItemId: exchanged.itemId,
          accessTokenEncrypted: token,
          status: 'connected',
          transactionsCursor: null,
          institutionName: institution?.name ?? stale.institutionName,
        },
      })
    : await prisma.bankConnection.upsert({
        where: {
          userId_provider_externalItemId: {
            userId,
            provider: 'plaid',
            externalItemId: exchanged.itemId,
          },
        },
        update: {
          accessTokenEncrypted: token,
          status: 'connected',
          institutionName: institution?.name ?? undefined,
          transactionsCursor: null,
        },
        create: {
          userId,
          provider: 'plaid',
          externalItemId: exchanged.itemId,
          accessTokenEncrypted: token,
          status: 'connected',
          institutionName: institution?.name ?? 'Linked bank',
        },
      });

  await audit({
    userId,
    eventType: 'bank.connect',
    entityType: 'bank_connection',
    entityId: connection.id,
    metadata: { provider: 'plaid', institutionName: institution?.name ?? null },
  });

  return syncBankConnection(userId, connection.id);
}

export async function syncBankConnection(userId: string, connectionId: string) {
  const connection = await prisma.bankConnection.findFirst({
    where: { id: connectionId, userId },
  });
  if (!connection) {
    throw Object.assign(new Error('Bank connection not found'), { statusCode: 404 });
  }
  if (connection.status === 'disconnected' || !connection.accessTokenEncrypted) {
    throw Object.assign(new Error('Bank connection is disconnected'), { statusCode: 409 });
  }

  const accessToken = decryptSecret(connection.accessTokenEncrypted);
  await dedupeUserBankData(userId, { keepConnectionId: connection.id });
  const { accounts, institutionId } = await fetchPlaidAccounts(accessToken);
  const institutionName = connection.institutionName ?? 'Linked bank';
  const institution = await prisma.institution.upsert({
    where: {
      provider_externalInstitutionId: {
        provider: 'plaid',
        externalInstitutionId: institutionId ?? connection.externalItemId,
      },
    },
    update: { name: institutionName },
    create: {
      name: institutionName,
      provider: 'plaid',
      externalInstitutionId: institutionId ?? connection.externalItemId,
    },
  });

  const accountIds = new Map<string, string>();
  for (const raw of accounts.filter((account) => account.type === 'depository' || account.type === 'credit')) {
    const snapshot = mapPlaidAccount(raw);
    const row = await resolveSyncedAccount({
      userId,
      connectionId: connection.id,
      institutionId: institution.id,
      name: snapshot.name,
      type: snapshot.type as AccountType,
      currency: snapshot.currency,
      currentBalance: snapshot.currentBalance,
      availableBalance: snapshot.availableBalance,
      externalAccountId: snapshot.externalAccountId,
    });
    accountIds.set(snapshot.externalAccountId, row.id);
  }

  let cursor = connection.transactionsCursor;
  let imported = 0;
  let hasMore = true;
  while (hasMore) {
    const page = await fetchPlaidTransactionsPage(accessToken, cursor);
    const incoming = [...page.added, ...page.modified]
      .map(mapPlaidTransaction)
      .filter((item): item is NonNullable<typeof item> => item !== null);
    for (const tx of incoming) {
      const accountId = accountIds.get(tx.externalAccountId);
      if (!accountId) continue;
      const existing = await prisma.transaction.findUnique({
        where: {
          accountId_externalTransactionId: {
            accountId,
            externalTransactionId: tx.externalTransactionId,
          },
        },
      });
      if (existing) {
        if (existing.categorizationStatus === 'confirmed') {
          await prisma.transaction.update({
            where: { id: existing.id },
            data: {
              amount: tx.amount,
              transactionDate: parseDate(tx.date),
            },
          });
          continue;
        }
        await prisma.transaction.update({
          where: { id: existing.id },
          data: {
            merchant: tx.merchant,
            description: tx.description,
            amount: tx.amount,
            currency: tx.currency,
            transactionDate: parseDate(tx.date),
            transactionType: tx.transactionType,
          },
        });
        continue;
      }
      if (
        await bankTransactionExists({
          userId,
          merchant: tx.merchant,
          amount: tx.amount,
          date: parseDate(tx.date),
          transactionType: tx.transactionType,
        })
      ) {
        continue;
      }
      const created = await prisma.transaction.create({
        data: {
          userId,
          accountId,
          externalTransactionId: tx.externalTransactionId,
          merchant: tx.merchant,
          description: tx.description,
          amount: tx.amount,
          currency: tx.currency ?? 'USD',
          transactionDate: parseDate(tx.date),
          transactionType: tx.transactionType,
          source: 'bank',
          categorizationStatus: 'unreviewed',
        },
      });
      imported += 1;
      await categorizeAndApply({
        userId,
        transactionId: created.id,
        merchant: created.merchant,
        description: created.description,
        amount: created.amount.toFixed(2),
        date: created.transactionDate,
      });
    }
    cursor = page.nextCursor;
    hasMore = page.hasMore;
  }

  try {
    const historical = (await fetchPlaidTransactionsRange(accessToken, 365))
      .map(mapPlaidTransaction)
      .filter((item): item is NonNullable<typeof item> => item !== null);
    for (const tx of historical) {
      const accountId = accountIds.get(tx.externalAccountId);
      if (!accountId) continue;
      const existing = await prisma.transaction.findUnique({
        where: {
          accountId_externalTransactionId: {
            accountId,
            externalTransactionId: tx.externalTransactionId,
          },
        },
      });
      if (existing) continue;
      if (
        await bankTransactionExists({
          userId,
          merchant: tx.merchant,
          amount: tx.amount,
          date: parseDate(tx.date),
          transactionType: tx.transactionType,
        })
      ) {
        continue;
      }
      const created = await prisma.transaction.create({
        data: {
          userId,
          accountId,
          externalTransactionId: tx.externalTransactionId,
          merchant: tx.merchant,
          description: tx.description,
          amount: tx.amount,
          currency: tx.currency ?? 'USD',
          transactionDate: parseDate(tx.date),
          transactionType: tx.transactionType,
          source: 'bank',
          categorizationStatus: 'unreviewed',
        },
      });
      imported += 1;
      await categorizeAndApply({
        userId,
        transactionId: created.id,
        merchant: created.merchant,
        description: created.description,
        amount: created.amount.toFixed(2),
        date: created.transactionDate,
      });
    }
  } catch (error) {
    await audit({
      userId,
      eventType: 'bank.sync.history',
      entityType: 'bank_connection',
      entityId: connection.id,
      metadata: { error: error instanceof Error ? error.message : 'history fetch failed' },
    });
  }

  await prisma.account.deleteMany({
    where: {
      userId,
      bankConnectionId: connection.id,
      type: 'other',
      transactions: { none: { source: { not: 'bank' } } },
    },
  });

  const updated = await prisma.bankConnection.update({
    where: { id: connection.id },
    data: {
      transactionsCursor: cursor,
      lastSyncedAt: new Date(),
      status: 'connected',
      institutionName: connection.institutionName ?? institutionName,
    },
    include: { accounts: { select: { id: true, name: true, type: true, currentBalance: true } } },
  });

  await refreshDetectedSubscriptions(userId);
  await applyInternalTransferMatches(userId);
  await dedupeUserBankData(userId, { keepConnectionId: connection.id });
  await audit({
    userId,
    eventType: 'bank.sync',
    entityType: 'bank_connection',
    entityId: connection.id,
    metadata: { imported },
  });

  return serialize({
    id: updated.id,
    provider: updated.provider,
    status: updated.status,
    institutionName: updated.institutionName,
    lastSyncedAt: updated.lastSyncedAt,
    imported,
    accounts: updated.accounts,
  });
}

export async function disconnectBankConnection(userId: string, connectionId: string) {
  const connection = await prisma.bankConnection.findFirst({
    where: { id: connectionId, userId },
  });
  if (!connection) {
    throw Object.assign(new Error('Bank connection not found'), { statusCode: 404 });
  }
  if (connection.accessTokenEncrypted) {
    try {
      await removePlaidItem(decryptSecret(connection.accessTokenEncrypted));
    } catch {
      // Local disconnect still wins if Plaid already revoked the item.
    }
  }
  await prisma.account.updateMany({
    where: { bankConnectionId: connection.id, userId },
    data: { connectionStatus: 'disconnected' },
  });
  await prisma.bankConnection.update({
    where: { id: connection.id },
    data: {
      status: 'disconnected',
      accessTokenEncrypted: encryptSecret(''),
      transactionsCursor: null,
    },
  });
  await audit({
    userId,
    eventType: 'bank.disconnect',
    entityType: 'bank_connection',
    entityId: connection.id,
    metadata: { provider: connection.provider },
  });
  return { ok: true };
}
