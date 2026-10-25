import { DEFAULT_CATEGORY_NAMES } from '@finance-os/shared';
import { prisma } from '../prisma.js';

export async function ensureDefaultCategories() {
  const existing = await prisma.category.findMany({ where: { userId: null } });
  const have = new Set(existing.map((item) => item.name));
  for (const name of DEFAULT_CATEGORY_NAMES) {
    if (have.has(name)) continue;
    await prisma.category.create({ data: { name, userId: null } });
  }
}

export async function visibleCategories(userId: string) {
  await ensureDefaultCategories();
  return prisma.category.findMany({
    where: { OR: [{ userId: null }, { userId }], isArchived: false },
    orderBy: { name: 'asc' },
  });
}

export async function allVisibleCategories(userId: string) {
  await ensureDefaultCategories();
  return prisma.category.findMany({
    where: { OR: [{ userId: null }, { userId }] },
    orderBy: { name: 'asc' },
  });
}
