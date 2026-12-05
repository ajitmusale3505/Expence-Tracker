import dotenv from 'dotenv';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export async function resetTestDatabase(): Promise<void> {
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) {
    throw new Error('TEST_DATABASE_URL is required in .env to run Playwright E2E tests.');
  }

  const prisma = new PrismaClient({
    datasources: {
      db: { url: testUrl },
    },
  });

  try {
    const rows = await prisma.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
    const dbName = rows[0]?.db ?? '';
    if (!dbName.endsWith('_test')) {
      throw new Error(`Refusing to reset non-test database "${dbName}".`);
    }

    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE audit_events, recurring_expense_templates, budgets, expenses, user_settings, categories, sessions, users RESTART IDENTITY CASCADE'
    );
  } finally {
    await prisma.$disconnect();
  }
}
