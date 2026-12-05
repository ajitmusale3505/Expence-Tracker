import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { hashPassword } from '../lib/security.js';
import { isTestDatabaseReachable, resetDatabase, setupAuthenticatedAgent } from './helpers/db.js';

describe('Expenses & Categories API integration (Milestone 2)', async () => {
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

  it('enforces amount/input validation and category uniqueness, rename, and archive', async () => {
    const { agent, csrfToken, categories } = await setupAuthenticatedAgent(app);
    const defaultCat = categories[0]!;

    // Invalid amount <= 0 rejected
    const zeroAmt = await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: '2026-11-28',
        itemName: 'Invalid Zero',
        amountMinor: 0,
        categoryId: defaultCat.id,
        paymentMethod: 'UPI',
      });
    expect(zeroAmt.status).toBe(400);

    // Invalid UUID category rejected
    const badCat = await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: '2026-11-28',
        itemName: 'Bad Cat',
        amountMinor: 1500,
        categoryId: '00000000-0000-0000-0000-000000000999',
        paymentMethod: 'UPI',
      });
    expect(badCat.status).toBe(400);

    // Create custom category + reject case-insensitive duplicate
    const createdCat = await agent
      .post('/api/categories')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Pet Care', colorToken: '#10b981' });
    expect(createdCat.status).toBe(201);
    const petCatId = createdCat.body.item.id as string;

    const dupCat = await agent
      .post('/api/categories')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: '  pet care  ' });
    expect(dupCat.status).toBe(409);

    // Rename & archive category
    const renamed = await agent
      .patch(`/api/categories/${petCatId}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Pets & Vet', isArchived: true });
    expect(renamed.status).toBe(200);
    expect(renamed.body.item.name).toBe('Pets & Vet');
    expect(renamed.body.item.isArchived).toBe(true);

    // Excluded by default, visible with includeArchived=true
    const activeOnly = await agent.get('/api/categories');
    expect(activeOnly.body.items.some((c: { id: string }) => c.id === petCatId)).toBe(false);

    const withArchived = await agent.get('/api/categories?includeArchived=true');
    expect(withArchived.body.items.some((c: { id: string }) => c.id === petCatId)).toBe(true);
  });

  it('isolates expenses and categories across different users (UUID scoping)', async () => {
    const { agent, csrfToken } = await setupAuthenticatedAgent(app);

    const otherUser = await prisma.user.create({
      data: {
        email: 'other@example.com',
        displayName: 'Other',
        passwordHash: await hashPassword('AnotherPassword123!'),
      },
    });
    const otherCat = await prisma.category.create({
      data: {
        userId: otherUser.id,
        name: 'Other Private Cat',
        normalizedName: 'other private cat',
        icon: 'tag',
        colorToken: '#3b82f6',
      },
    });
    const otherExp = await prisma.expense.create({
      data: {
        userId: otherUser.id,
        expenseDate: new Date('2026-11-28T00:00:00.000Z'),
        itemName: 'Secret Expense',
        amountMinor: 50000n,
        currency: 'INR',
        categoryId: otherCat.id,
        paymentMethod: 'UPI',
      },
    });

    // Cannot assign other user's category
    const createCrossCat = await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: '2026-11-28',
        itemName: 'Attempt',
        amountMinor: 1000,
        categoryId: otherCat.id,
        paymentMethod: 'UPI',
      });
    expect(createCrossCat.status).toBe(400);

    // Cannot read, patch, delete, or restore other user's expense
    expect((await agent.get(`/api/expenses/${otherExp.id}`)).status).toBe(404);
    expect(
      (
        await agent
          .patch(`/api/expenses/${otherExp.id}`)
          .set('X-CSRF-Token', csrfToken)
          .send({ itemName: 'Hacked' })
      ).status
    ).toBe(404);
    expect(
      (await agent.delete(`/api/expenses/${otherExp.id}`).set('X-CSRF-Token', csrfToken)).status
    ).toBe(404);
    expect(
      (
        await agent
          .post(`/api/expenses/${otherExp.id}/restore`)
          .set('X-CSRF-Token', csrfToken)
      ).status
    ).toBe(404);
  });

  it('supports CRUD, soft-delete, undo restore, search (item/merchant/notes/tags), pagination, and exact filtered totals', async () => {
    const { agent, csrfToken, categories } = await setupAuthenticatedAgent(app);
    const catFood = categories.find((c) => c.name === 'Food & Dining') ?? categories[0]!;
    const catTravel = categories.find((c) => c.name === 'Transport & Fuel') ?? categories[1]!;

    const fixtures = [
      {
        expenseDate: '2026-11-10',
        itemName: 'Filter Coffee',
        amountMinor: 4500,
        categoryId: catFood.id,
        paymentMethod: 'UPI',
        merchant: 'Third Wave',
        notes: 'Morning caffeine',
        tags: ['work', 'coffee'],
      },
      {
        expenseDate: '2026-11-12',
        itemName: 'Metro Smartcard Topup',
        amountMinor: 50000,
        categoryId: catTravel.id,
        paymentMethod: 'Debit card',
        merchant: 'Namma Metro',
        notes: 'Commute pass',
        tags: ['commute'],
      },
      {
        expenseDate: '2026-11-15',
        itemName: 'Team Lunch',
        amountMinor: 125075,
        categoryId: catFood.id,
        paymentMethod: 'Credit card',
        merchant: 'MTR',
        notes: 'Client meeting',
        tags: ['work', 'client'],
      },
    ];

    const createdIds: string[] = [];
    for (const item of fixtures) {
      const res = await agent.post('/api/expenses').set('X-CSRF-Token', csrfToken).send(item);
      expect(res.status).toBe(201);
      createdIds.push(res.body.item.id as string);
    }

    // Update preserves id and createdAt
    const firstId = createdIds[0]!;
    const beforeGet = await agent.get(`/api/expenses/${firstId}`);
    const patchRes = await agent
      .patch(`/api/expenses/${firstId}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ amountMinor: 5500, notes: 'Updated caffeine note' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.item.id).toBe(firstId);
    expect(patchRes.body.item.createdAt).toBe(beforeGet.body.item.createdAt);
    expect(patchRes.body.item.amountMinor).toBe(5500);

    // Search by tag 'work' matches Coffee (5500) + Lunch (125075) across pages (pageSize=1)
    const page1 = await agent.get('/api/expenses?q=work&page=1&pageSize=1&sortBy=amountMinor&sortDir=asc');
    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(1);
    expect(page1.body.items[0].itemName).toBe('Filter Coffee');
    expect(page1.body.filteredCount).toBe(2);
    expect(page1.body.filteredTotalMinor).toBe(5500 + 125075);
    expect(page1.body.pagination.totalPages).toBe(2);

    const page2 = await agent.get('/api/expenses?q=work&page=2&pageSize=1&sortBy=amountMinor&sortDir=asc');
    expect(page2.status).toBe(200);
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.items[0].itemName).toBe('Team Lunch');
    expect(page2.body.filteredTotalMinor).toBe(5500 + 125075);

    // Soft-delete excludes from list & filteredTotalMinor, then restore brings it back
    const delRes = await agent.delete(`/api/expenses/${firstId}`).set('X-CSRF-Token', csrfToken);
    expect(delRes.status).toBe(200);

    const afterDelete = await agent.get('/api/expenses?q=work');
    expect(afterDelete.body.filteredCount).toBe(1);
    expect(afterDelete.body.filteredTotalMinor).toBe(125075);

    const restoreRes = await agent
      .post(`/api/expenses/${firstId}/restore`)
      .set('X-CSRF-Token', csrfToken);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.item.deletedAt).toBeNull();

    const afterRestore = await agent.get('/api/expenses?q=work');
    expect(afterRestore.body.filteredCount).toBe(2);
    expect(afterRestore.body.filteredTotalMinor).toBe(5500 + 125075);
  });
});
