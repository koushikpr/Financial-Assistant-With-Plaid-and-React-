import { matchInternalBankTransfers } from '@finance-os/shared';
import { prisma } from '../prisma.js';
import { asMoney } from '../lib/serialize.js';

export async function applyInternalTransferMatches(userId: string) {
  const rows = await prisma.transaction.findMany({
    where: { userId },
    include: {
      account: { include: { institution: true } },
      category: { select: { name: true } },
    },
  });
  const matches = matchInternalBankTransfers(
    rows.map((row) => ({
      id: row.id,
      amount: asMoney(row.amount),
      date: row.transactionDate,
      transactionType: row.transactionType,
      accountName: row.account.name,
      institutionName: row.account.institution?.name,
      categoryName: row.category?.name,
    })),
  );
  const ids = [...new Set(matches.flatMap((item) => [item.outId, item.inId]))];
  if (ids.length) {
    await prisma.transaction.updateMany({
      where: { id: { in: ids }, userId },
      data: { transactionType: 'transfer', excludeFromTax: true },
    });
  }
  return matches;
}
