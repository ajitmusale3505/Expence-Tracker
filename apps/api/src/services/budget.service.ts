import {
  bigIntToSafeNumber,
  getMonthRange,
  isValidMonthString,
  type BudgetDto,
} from '@tracker/shared';
import { notFoundError, validationError } from '../lib/errors.js';
import { parsePgDateOnly } from '../lib/mappers.js';
import { prisma } from '../lib/prisma.js';
import { categoryRepository } from '../repositories/category.repository.js';

function computeBudgetStatus(
  percentUsed: number,
  warningPct: number,
  criticalPct: number
): BudgetDto['status'] {
  if (percentUsed >= 100) return 'exceeded';
  if (percentUsed >= criticalPct) return 'critical';
  if (percentUsed >= warningPct) return 'warning';
  return 'ok';
}

export async function listBudgetsForMonth(userId: string, month: string): Promise<BudgetDto[]> {
  if (!isValidMonthString(month)) {
    throw validationError('Month must be in YYYY-MM format.', { month: 'Use YYYY-MM format.' });
  }

  const range = getMonthRange(month);
  const [budgets, expenses, settings] = await Promise.all([
    prisma.budget.findMany({
      where: { userId, month },
      include: { category: { select: { name: true } } },
      orderBy: [{ categoryId: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.expense.findMany({
      where: {
        userId,
        deletedAt: null,
        expenseDate: {
          gte: parsePgDateOnly(range.from),
          lte: parsePgDateOnly(range.to),
        },
      },
      select: { categoryId: true, amountMinor: true },
    }),
    prisma.userSettings.findUnique({ where: { userId } }),
  ]);

  const warningPct = settings?.budgetWarningPct ?? 75;
  const criticalPct = settings?.budgetCriticalPct ?? 90;

  let overallSpentBig = 0n;
  const spentByCategory = new Map<string, bigint>();
  for (const exp of expenses) {
    overallSpentBig += exp.amountMinor;
    spentByCategory.set(
      exp.categoryId,
      (spentByCategory.get(exp.categoryId) ?? 0n) + exp.amountMinor
    );
  }

  return budgets.map((b) => {
    const limitMinor = bigIntToSafeNumber(b.limitMinor, 'limitMinor');
    const spentBig = b.categoryId === null ? overallSpentBig : (spentByCategory.get(b.categoryId) ?? 0n);
    const spentMinor = bigIntToSafeNumber(spentBig, 'spentMinor');
    const remainingMinor = limitMinor - spentMinor;
    const percentUsed = limitMinor > 0 ? Math.round((spentMinor / limitMinor) * 1000) / 10 : 0;

    return {
      id: b.id,
      month: b.month,
      categoryId: b.categoryId,
      categoryName: b.category?.name ?? null,
      limitMinor,
      spentMinor,
      remainingMinor,
      percentUsed,
      status: computeBudgetStatus(percentUsed, warningPct, criticalPct),
      currency: b.currency.trim(),
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    };
  });
}

export async function upsertBudget(
  userId: string,
  input: { month: string; categoryId: string | null; limitMinor: number; currency?: string }
): Promise<BudgetDto> {
  if (input.categoryId !== null) {
    const cat = await categoryRepository.findOwnedById(userId, input.categoryId);
    if (!cat) {
      throw validationError('Selected category is invalid.', { categoryId: 'Category not found.' });
    }
  }

  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: { currency: true },
  });
  const currency = (input.currency ?? settings?.currency ?? 'INR').trim().toUpperCase();

  await prisma.$transaction(async (tx) => {
    const existing = await tx.budget.findFirst({
      where: {
        userId,
        month: input.month,
        categoryId: input.categoryId,
      },
    });

    if (existing) {
      await tx.budget.update({
        where: { id: existing.id },
        data: { limitMinor: BigInt(input.limitMinor), currency },
      });
    } else {
      await tx.budget.create({
        data: {
          userId,
          month: input.month,
          categoryId: input.categoryId,
          limitMinor: BigInt(input.limitMinor),
          currency,
        },
      });
    }
  });

  const all = await listBudgetsForMonth(userId, input.month);
  const found = all.find((b) => b.categoryId === input.categoryId);
  if (!found) throw notFoundError('Budget not found after save.');
  return found;
}

export async function deleteBudget(userId: string, budgetId: string): Promise<{ id: string }> {
  const existing = await prisma.budget.findFirst({
    where: { id: budgetId, userId },
  });
  if (!existing) {
    throw notFoundError('Budget not found.');
  }
  await prisma.budget.delete({ where: { id: existing.id } });
  return { id: existing.id };
}
