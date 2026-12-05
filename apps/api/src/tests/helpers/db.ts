import type { ExpenseCategoryDto } from '@tracker/shared';
import type { Express } from 'express';
import request from 'supertest';
import { prisma } from '../../lib/prisma.js';

export async function resetDatabase(): Promise<void> {
  const rows = await prisma.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
  const dbName = rows[0]?.db ?? '';
  if (!dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to truncate non-test database "${dbName}". Configure TEST_DATABASE_URL to point to a *_test database.`
    );
  }
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE audit_events, recurring_expense_templates, budgets, expenses, user_settings, categories, sessions, users RESTART IDENTITY CASCADE'
  );
}

export async function isTestDatabaseReachable(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export async function setupAuthenticatedAgent(app: Express): Promise<{
  agent: ReturnType<typeof request.agent>;
  csrfToken: string;
  userId: string;
  categories: ExpenseCategoryDto[];
}> {
  const agent = request.agent(app);
  const setupRes = await agent.post('/api/auth/setup').send({
    email: 'owner@example.com',
    displayName: 'Owner',
    password: 'StrongPassword123!',
  });

  if (setupRes.status !== 201) {
    throw new Error(`Expected 201 from /api/auth/setup, got ${setupRes.status}: ${JSON.stringify(setupRes.body)}`);
  }

  const csrfToken = setupRes.body.csrfToken as string;
  const userId = setupRes.body.user.id as string;

  const catsRes = await agent.get('/api/categories?includeArchived=true');
  if (catsRes.status !== 200) {
    throw new Error(`Expected 200 from /api/categories, got ${catsRes.status}`);
  }

  return {
    agent,
    csrfToken,
    userId,
    categories: catsRes.body.items as ExpenseCategoryDto[],
  };
}
