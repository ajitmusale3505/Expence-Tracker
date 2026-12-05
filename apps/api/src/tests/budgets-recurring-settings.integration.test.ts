import { getTodayInTimeZone } from '@tracker/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { hashPassword } from '../lib/security.js';
import { isTestDatabaseReachable, resetDatabase, setupAuthenticatedAgent } from './helpers/db.js';

describe('Budgets, Recurring Templates & Settings API integration (Milestone 5)', async () => {
  const dbReady = await isTestDatabaseReachable();
  const app = createApp({ authRateLimitMax: 100 });

  beforeAll(() => {
    if (!dbReady) {
      throw new Error('PostgreSQL 17 test database is not reachable.');
    }
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it('tracks overall and category budgets with threshold statuses and updates cleanly', async () => {
    const { agent, csrfToken, categories } = await setupAuthenticatedAgent(app);
    const today = getTodayInTimeZone('Asia/Kolkata');
    const month = today.slice(0, 7);
    const food = categories.find((c) => c.name === 'Food & Dining') ?? categories[0]!;

    // Upsert overall budget (1000.00 INR = 100000 paise) and food budget (400.00 INR = 40000 paise)
    const overall1 = await agent
      .put('/api/budgets')
      .set('X-CSRF-Token', csrfToken)
      .send({ month, categoryId: null, limitMinor: 100000 });
    expect(overall1.status).toBe(200);
    expect(overall1.body.item.status).toBe('ok');

    // Re-upserting overall budget updates existing row rather than duplicating
    const overall2 = await agent
      .put('/api/budgets')
      .set('X-CSRF-Token', csrfToken)
      .send({ month, categoryId: null, limitMinor: 100000 });
    expect(overall2.body.item.id).toBe(overall1.body.item.id);

    await agent
      .put('/api/budgets')
      .set('X-CSRF-Token', csrfToken)
      .send({ month, categoryId: food.id, limitMinor: 40000 });

    // Spend 360.00 on Food => 90% of Food (critical), 36% of Overall (ok)
    await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: today,
        itemName: 'Groceries',
        amountMinor: 36000,
        categoryId: food.id,
        paymentMethod: 'UPI',
      });

    const list1 = await agent.get(`/api/budgets?month=${month}`);
    const foodB1 = list1.body.items.find((b: { categoryId: string | null }) => b.categoryId === food.id);
    const overallB1 = list1.body.items.find((b: { categoryId: string | null }) => b.categoryId === null);
    expect(foodB1.status).toBe('critical');
    expect(foodB1.percentUsed).toBe(90);
    expect(overallB1.status).toBe('ok');

    // Spend another 50.00 => 102.5% of Food (exceeded)
    await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: today,
        itemName: 'Coffee',
        amountMinor: 5000,
        categoryId: food.id,
        paymentMethod: 'UPI',
      });

    const list2 = await agent.get(`/api/budgets?month=${month}`);
    const foodB2 = list2.body.items.find((b: { categoryId: string | null }) => b.categoryId === food.id);
    expect(foodB2.status).toBe('exceeded');
    expect(foodB2.remainingMinor).toBe(-1000);
  });

  it('never auto-creates expenses from recurring templates, and advances due date only after explicit save', async () => {
    const { agent, csrfToken, categories, userId } = await setupAuthenticatedAgent(app);
    const bills = categories.find((c) => c.name === 'Bills & Utilities') ?? categories[0]!;

    const tplRes = await agent
      .post('/api/recurring')
      .set('X-CSRF-Token', csrfToken)
      .send({
        title: 'Fiber Internet',
        suggestedAmountMinor: 99900,
        categoryId: bills.id,
        paymentMethod: 'UPI',
        interval: 'monthly',
        nextDueDate: '2026-11-01',
      });
    expect(tplRes.status).toBe(201);
    const tplId = tplRes.body.item.id as string;

    // Must not auto-create any expense
    expect(await prisma.expense.count({ where: { userId } })).toBe(0);

    // Explicit save with advanceRecurringId creates expense AND advances nextDueDate
    const saveRes = await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: '2026-11-28',
        itemName: 'Fiber Internet',
        amountMinor: 99900,
        categoryId: bills.id,
        paymentMethod: 'UPI',
        source: 'recurring-template',
        advanceRecurringId: tplId,
      });
    expect(saveRes.status).toBe(201);
    expect(await prisma.expense.count({ where: { userId } })).toBe(1);

    const listTpl = await agent.get('/api/recurring');
    expect(listTpl.body.items[0].nextDueDate).toBe('2026-12-01');
  });

  it('persists settings and scopes Clear All Data strictly to authenticated user', async () => {
    const { agent, csrfToken, categories, userId } = await setupAuthenticatedAgent(app);
    const cat = categories[0]!;

    const patchSettings = await agent
      .patch('/api/settings')
      .set('X-CSRF-Token', csrfToken)
      .send({
        theme: 'dark',
        dateFormat: 'YYYY-MM-DD',
        budgetWarningPct: 70,
        budgetCriticalPct: 85,
      });
    expect(patchSettings.status).toBe(200);
    expect(patchSettings.body.settings.theme).toBe('dark');
    expect(patchSettings.body.settings.budgetCriticalPct).toBe(85);

    // Reject critical <= warning
    const invalidThreshold = await agent
      .patch('/api/settings')
      .set('X-CSRF-Token', csrfToken)
      .send({ budgetWarningPct: 90, budgetCriticalPct: 85 });
    expect(invalidThreshold.status).toBe(400);

    // Create secondary user with an expense to verify isolation on clear-data
    const otherUser = await prisma.user.create({
      data: {
        email: 'other2@example.com',
        displayName: 'Other 2',
        passwordHash: await hashPassword('AnotherPassword123!'),
      },
    });
    const otherCat = await prisma.category.create({
      data: {
        userId: otherUser.id,
        name: 'Other Cat',
        normalizedName: 'other cat',
        icon: 'tag',
        colorToken: '#10b981',
      },
    });
    await prisma.expense.create({
      data: {
        userId: otherUser.id,
        expenseDate: new Date('2026-11-28T00:00:00.000Z'),
        itemName: 'Other Expense',
        amountMinor: 2500n,
        currency: 'INR',
        categoryId: otherCat.id,
        paymentMethod: 'Cash',
      },
    });

    await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: '2026-11-28',
        itemName: 'Owner Expense',
        amountMinor: 1500,
        categoryId: cat.id,
        paymentMethod: 'UPI',
      });

    // Requires exact DELETE + valid password
    const badConfirm = await agent
      .post('/api/settings/clear-data')
      .set('X-CSRF-Token', csrfToken)
      .send({ password: 'StrongPassword123!', confirmation: 'delete' });
    expect(badConfirm.status).toBe(400);

    const clearOk = await agent
      .post('/api/settings/clear-data')
      .set('X-CSRF-Token', csrfToken)
      .send({ password: 'StrongPassword123!', confirmation: 'DELETE' });
    expect(clearOk.status).toBe(200);
    expect(await prisma.expense.count({ where: { userId } })).toBe(0);
    expect(await prisma.expense.count({ where: { userId: otherUser.id } })).toBe(1);
    expect(await prisma.category.count({ where: { userId, isDefault: true } })).toBe(14);
  });
});
