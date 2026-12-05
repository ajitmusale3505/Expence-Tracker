import {
  APP_VERSION,
  BACKUP_FORMAT_VERSION,
  bigIntToSafeNumber,
} from '@tracker/shared';
import {
  formatPgDateOnly,
  fromPrismaExpenseSource,
  fromPrismaPaymentMethod,
  mapCategoryToDto,
  mapSettingsToDto,
} from '../lib/mappers.js';
import { prisma } from '../lib/prisma.js';

export async function generateJsonBackupSnapshot(userId: string, requestId?: string) {
  const snapshot = await prisma.$transaction(
    async (tx) => {
      const [settings, categories, expenses, budgets, recurring] = await Promise.all([
        tx.userSettings.findUnique({ where: { userId } }),
        tx.category.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
        tx.expense.findMany({
          where: { userId, deletedAt: null },
          orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
        }),
        tx.budget.findMany({ where: { userId }, orderBy: [{ month: 'asc' }] }),
        tx.recurringExpenseTemplate.findMany({
          where: { userId },
          orderBy: [{ nextDueDate: 'asc' }],
        }),
      ]);

      await tx.auditEvent.create({
        data: {
          userId,
          eventType: 'EXPORT_JSON',
          metadata: {
            expensesCount: expenses.length,
            categoriesCount: categories.length,
            budgetsCount: budgets.length,
            recurringCount: recurring.length,
          },
          requestId,
        },
      });

      return { settings, categories, expenses, budgets, recurring };
    },
    { isolationLevel: 'RepeatableRead' }
  );

  return {
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    settings: snapshot.settings ? mapSettingsToDto(snapshot.settings) : null,
    categories: snapshot.categories.map(mapCategoryToDto),
    expenses: snapshot.expenses.map((e) => ({
      id: e.id,
      expenseDate: formatPgDateOnly(e.expenseDate),
      itemName: e.itemName,
      amountMinor: bigIntToSafeNumber(e.amountMinor),
      currency: e.currency.trim(),
      categoryId: e.categoryId,
      paymentMethod: fromPrismaPaymentMethod(e.paymentMethod),
      quantity: e.quantity !== null ? Number(e.quantity) : null,
      unitPriceMinor: e.unitPriceMinor !== null ? bigIntToSafeNumber(e.unitPriceMinor) : null,
      merchant: e.merchant,
      notes: e.notes,
      tags: e.tags,
      source: fromPrismaExpenseSource(e.source),
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    })),
    budgets: snapshot.budgets.map((b) => ({
      id: b.id,
      month: b.month,
      categoryId: b.categoryId,
      limitMinor: bigIntToSafeNumber(b.limitMinor),
      currency: b.currency.trim(),
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    })),
    recurringTemplates: snapshot.recurring.map((r) => ({
      id: r.id,
      title: r.title,
      suggestedAmountMinor: bigIntToSafeNumber(r.suggestedAmountMinor),
      currency: r.currency.trim(),
      categoryId: r.categoryId,
      paymentMethod: fromPrismaPaymentMethod(r.paymentMethod),
      interval: r.interval,
      nextDueDate: formatPgDateOnly(r.nextDueDate),
      merchant: r.merchant,
      notes: r.notes,
      isActive: r.isActive,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })),
  };
}
