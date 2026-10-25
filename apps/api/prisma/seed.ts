import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DEFAULT_CATEGORY_NAMES } from '@finance-os/shared';

const prisma = new PrismaClient();

async function main() {
  for (const name of DEFAULT_CATEGORY_NAMES) {
    const found = await prisma.category.findFirst({ where: { name, userId: null } });
    if (!found) {
      await prisma.category.create({ data: { name, userId: null } });
    }
  }

  const email = 'demo@finance.local';
  const passwordHash = await bcrypt.hash('Demo1234!', 12);
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      displayName: 'Demo User',
      passwordHash,
      rentAmount: 0,
    },
  });

  const institution = await prisma.institution.upsert({
    where: { provider_externalInstitutionId: { provider: 'manual', externalInstitutionId: 'demo-bank' } },
    update: {},
    create: { name: 'Demo Bank', provider: 'manual', externalInstitutionId: 'demo-bank' },
  });

  const checking = await prisma.account.upsert({
    where: { userId_externalAccountId: { userId: user.id, externalAccountId: 'demo-checking' } },
    update: {},
    create: {
      userId: user.id,
      institutionId: institution.id,
      name: 'Everyday Checking',
      type: 'checking',
      currentBalance: '2840.55',
      availableBalance: '2840.55',
      externalAccountId: 'demo-checking',
    },
  });

  await prisma.account.upsert({
    where: { userId_externalAccountId: { userId: user.id, externalAccountId: 'demo-savings' } },
    update: {},
    create: {
      userId: user.id,
      institutionId: institution.id,
      name: 'High-Yield Savings',
      type: 'savings',
      currentBalance: '6200.00',
      availableBalance: '6200.00',
      externalAccountId: 'demo-savings',
    },
  });

  await prisma.account.upsert({
    where: { userId_externalAccountId: { userId: user.id, externalAccountId: 'demo-card' } },
    update: {},
    create: {
      userId: user.id,
      institutionId: institution.id,
      name: 'Everyday Card',
      type: 'credit',
      currentBalance: '400.00',
      availableBalance: '3600.00',
      externalAccountId: 'demo-card',
    },
  });

  const groceries = await prisma.category.findFirstOrThrow({ where: { name: 'Groceries', userId: null } });
  const dining = await prisma.category.findFirstOrThrow({ where: { name: 'Dining', userId: null } });
  const income = await prisma.category.findFirstOrThrow({ where: { name: 'Income', userId: null } });
  const rent = await prisma.category.findFirstOrThrow({ where: { name: 'Rent', userId: null } });
  const utilities = await prisma.category.findFirstOrThrow({
    where: { name: 'Bills & Utilities', userId: null },
  });
  const shopping = await prisma.category.findFirstOrThrow({
    where: { name: 'Amazon / Shopping', userId: null },
  });
  const transport = await prisma.category.findFirstOrThrow({
    where: { name: 'Transportation', userId: null },
  });
  const month = new Date().toISOString().slice(0, 7);

  for (const [category, limit] of [
    [groceries, '400.00'],
    [rent, '0.00'],
    [utilities, '220.00'],
  ] as const) {
    await prisma.budget.upsert({
      where: {
        userId_categoryId_month: { userId: user.id, categoryId: category.id, month },
      },
      update: { limitAmount: limit },
      create: { userId: user.id, categoryId: category.id, month, limitAmount: limit },
    });
  }

  const existingTx = await prisma.transaction.count({ where: { userId: user.id } });
  if (existingTx === 0) {
    await prisma.transaction.createMany({
      data: [
        {
          userId: user.id,
          accountId: checking.id,
          merchant: 'Acme Payroll',
          amount: '4200.00',
          transactionDate: new Date(),
          transactionType: 'income',
          categoryId: income.id,
          categorizationStatus: 'confirmed',
          source: 'manual',
        },
        {
          userId: user.id,
          accountId: checking.id,
          merchant: 'Whole Foods',
          amount: '86.42',
          transactionDate: new Date(),
          transactionType: 'expense',
          categoryId: groceries.id,
          categorizationStatus: 'confirmed',
          source: 'manual',
        },
        {
          userId: user.id,
          accountId: checking.id,
          merchant: 'Neighborhood Cafe',
          amount: '24.10',
          transactionDate: new Date(),
          transactionType: 'expense',
          categoryId: dining.id,
          categorizationStatus: 'confirmed',
          source: 'manual',
        },
      ],
    });
  }

  const utilitiesCat = utilities;
  for (const history of [
    { stamp: '2026-04-12', groceries: '162.40', dining: '88.20', utilities: '131.10', income: '4200.00' },
    { stamp: '2026-05-12', groceries: '171.15', dining: '102.40', utilities: '128.00', income: '4200.00' },
    { stamp: '2026-06-12', groceries: '154.80', dining: '95.60', utilities: '134.25', income: '4200.00' },
    { stamp: '2026-07-12', groceries: '188.30', dining: '121.00', utilities: '129.90', income: '4200.00' },
    { stamp: '2026-08-12', groceries: '176.55', dining: '109.75', utilities: '132.40', income: '4200.00' },
  ]) {
    const marker = `Seed ${history.stamp}`;
    const found = await prisma.transaction.findFirst({ where: { userId: user.id, merchant: marker } });
    if (!found) await prisma.transaction.createMany({
      data: [
        {
          userId: user.id,
          accountId: checking.id,
          merchant: marker,
          amount: history.income,
          transactionDate: new Date(`${history.stamp}T12:00:00.000Z`),
          transactionType: 'income',
          categoryId: income.id,
          categorizationStatus: 'confirmed',
          source: 'manual',
        },
        {
          userId: user.id,
          accountId: checking.id,
          merchant: `Market ${history.stamp}`,
          amount: history.groceries,
          transactionDate: new Date(`${history.stamp}T12:00:00.000Z`),
          transactionType: 'expense',
          categoryId: groceries.id,
          categorizationStatus: 'confirmed',
          source: 'manual',
        },
        {
          userId: user.id,
          accountId: checking.id,
          merchant: `Cafe ${history.stamp}`,
          amount: history.dining,
          transactionDate: new Date(`${history.stamp}T12:00:00.000Z`),
          transactionType: 'expense',
          categoryId: dining.id,
          categorizationStatus: 'confirmed',
          source: 'manual',
        },
        {
          userId: user.id,
          accountId: checking.id,
          merchant: `Utility ${history.stamp}`,
          amount: history.utilities,
          transactionDate: new Date(`${history.stamp}T12:00:00.000Z`),
          transactionType: 'expense',
          categoryId: utilitiesCat.id,
          categorizationStatus: 'confirmed',
          source: 'manual',
        },
      ],
    });
    const extraMarker = `Planner extra ${history.stamp}`;
    const extra = await prisma.transaction.findFirst({ where: { userId: user.id, merchant: extraMarker } });
    if (!extra) {
      await prisma.transaction.createMany({
        data: [
          {
            userId: user.id,
            accountId: checking.id,
            merchant: extraMarker,
            amount: '2480.00',
            transactionDate: new Date(`${history.stamp}T13:00:00.000Z`),
            transactionType: 'expense',
            categoryId: rent.id,
            categorizationStatus: 'confirmed',
            source: 'manual',
          },
          {
            userId: user.id,
            accountId: checking.id,
            merchant: `Shop ${history.stamp}`,
            amount: '214.50',
            transactionDate: new Date(`${history.stamp}T13:00:00.000Z`),
            transactionType: 'expense',
            categoryId: shopping.id,
            categorizationStatus: 'confirmed',
            source: 'manual',
          },
          {
            userId: user.id,
            accountId: checking.id,
            merchant: `Fuel ${history.stamp}`,
            amount: '48.20',
            transactionDate: new Date(`${history.stamp}T13:00:00.000Z`),
            transactionType: 'expense',
            categoryId: transport.id,
            categorizationStatus: 'confirmed',
            source: 'manual',
          },
        ],
      });
    }
  }

  const plannerMonth = `${month}-08`;
  const plannerMarker = `Planner extra ${plannerMonth}`;
  if (!(await prisma.transaction.findFirst({ where: { userId: user.id, merchant: plannerMarker } }))) {
    await prisma.transaction.createMany({
      data: [
        {
          userId: user.id,
          accountId: checking.id,
          merchant: plannerMarker,
          amount: '2643.95',
          transactionDate: new Date(`${plannerMonth}T13:00:00.000Z`),
          transactionType: 'expense',
          categoryId: rent.id,
          categorizationStatus: 'confirmed',
          source: 'manual',
        },
        {
          userId: user.id,
          accountId: checking.id,
          merchant: `Shop ${plannerMonth}`,
          amount: '299.93',
          transactionDate: new Date(`${plannerMonth}T13:00:00.000Z`),
          transactionType: 'expense',
          categoryId: shopping.id,
          categorizationStatus: 'confirmed',
          source: 'manual',
        },
        {
          userId: user.id,
          accountId: checking.id,
          merchant: `Fuel ${plannerMonth}`,
          amount: '15.99',
          transactionDate: new Date(`${plannerMonth}T13:00:00.000Z`),
          transactionType: 'expense',
          categoryId: transport.id,
          categorizationStatus: 'confirmed',
          source: 'manual',
        },
        {
          userId: user.id,
          accountId: checking.id,
          merchant: `Utility ${plannerMonth}`,
          amount: '129.91',
          transactionDate: new Date(`${plannerMonth}T13:00:00.000Z`),
          transactionType: 'expense',
          categoryId: utilities.id,
          categorizationStatus: 'confirmed',
          source: 'manual',
        },
      ],
    });
  }

  if ((await prisma.savingsGoal.count({ where: { userId: user.id } })) === 0) {
    await prisma.savingsGoal.create({
      data: {
        userId: user.id,
        name: 'Emergency fund',
        targetAmount: '10000.00',
        currentAmount: '2500.00',
        priority: 'high',
        monthlyTarget: '400.00',
      },
    });
  }

  for (const item of [
    { name: 'Noise-cancelling headphones', price: '180.00', category: 'Electronics', priority: 'medium' as const },
    { name: 'Wishlist item 1', price: '300.00', category: 'Personal', priority: 'high' as const },
    { name: 'Weekend trip', price: '650.00', category: 'Travel', priority: 'low' as const },
  ]) {
    const existing = await prisma.wishlistItem.findFirst({ where: { userId: user.id, name: item.name } });
    if (!existing) {
      await prisma.wishlistItem.create({ data: { userId: user.id, ...item } });
    }
  }

  console.log('Seeded demo@finance.local / Demo1234!');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
