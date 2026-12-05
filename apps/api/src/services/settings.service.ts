import type {
  DashboardRangePreset,
  DateFormat,
  PaymentMethod,
  ThemePreference,
  WeekStart,
} from '@tracker/shared';
import { unauthenticatedError, validationError } from '../lib/errors.js';
import { mapSettingsToDto, toPrismaPaymentMethod } from '../lib/mappers.js';
import { prisma } from '../lib/prisma.js';
import { verifyPassword } from '../lib/security.js';
import { categoryRepository } from '../repositories/category.repository.js';

export async function getUserSettings(userId: string) {
  const settings =
    (await prisma.userSettings.findUnique({ where: { userId } })) ??
    (await prisma.userSettings.create({ data: { userId } }));

  return mapSettingsToDto(settings);
}

export async function updateUserSettings(
  userId: string,
  input: {
    currency?: string;
    timezone?: string;
    weekStart?: WeekStart;
    dateFormat?: DateFormat;
    theme?: ThemePreference;
    defaultDashboardRange?: DashboardRangePreset;
    defaultCategoryId?: string | null;
    defaultPaymentMethod?: PaymentMethod | null;
    budgetWarningPct?: number;
    budgetCriticalPct?: number;
  }
) {
  const current =
    (await prisma.userSettings.findUnique({ where: { userId } })) ??
    (await prisma.userSettings.create({ data: { userId } }));

  if (input.defaultCategoryId) {
    const cat = await categoryRepository.findOwnedById(userId, input.defaultCategoryId);
    if (!cat) {
      throw validationError('Default category is invalid.', {
        defaultCategoryId: 'Category not found.',
      });
    }
  }

  const nextWarning = input.budgetWarningPct ?? current.budgetWarningPct;
  const nextCritical = input.budgetCriticalPct ?? current.budgetCriticalPct;
  if (nextCritical <= nextWarning) {
    throw validationError('Critical budget threshold must exceed warning threshold.', {
      budgetCriticalPct: 'Must be greater than warning threshold.',
    });
  }

  const updated = await prisma.userSettings.update({
    where: { userId },
    data: {
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      ...(input.weekStart !== undefined ? { weekStart: input.weekStart } : {}),
      ...(input.dateFormat !== undefined ? { dateFormat: input.dateFormat } : {}),
      ...(input.theme !== undefined ? { theme: input.theme } : {}),
      ...(input.defaultDashboardRange !== undefined
        ? { defaultDashboardRange: input.defaultDashboardRange }
        : {}),
      ...(input.defaultCategoryId !== undefined
        ? { defaultCategoryId: input.defaultCategoryId }
        : {}),
      ...(input.defaultPaymentMethod !== undefined
        ? {
            defaultPaymentMethod: input.defaultPaymentMethod
              ? toPrismaPaymentMethod(input.defaultPaymentMethod)
              : null,
          }
        : {}),
      budgetWarningPct: nextWarning,
      budgetCriticalPct: nextCritical,
    },
  });

  return mapSettingsToDto(updated);
}

export async function clearUserApplicationData(
  userId: string,
  password: string,
  requestId?: string
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw unauthenticatedError();

  const ok = await verifyPassword(user.passwordHash, password);
  if (!ok) {
    throw validationError('Password verification failed.', {
      password: 'Incorrect password.',
    });
  }

  return prisma.$transaction(async (tx) => {
    const deletedExpenses = await tx.expense.deleteMany({ where: { userId } });
    const deletedBudgets = await tx.budget.deleteMany({ where: { userId } });
    const deletedRecurring = await tx.recurringExpenseTemplate.deleteMany({ where: { userId } });

    await tx.userSettings.updateMany({
      where: { userId },
      data: { defaultCategoryId: null },
    });
    const deletedCustomCategories = await tx.category.deleteMany({
      where: { userId, isDefault: false },
    });
    await tx.category.updateMany({
      where: { userId, isDefault: true },
      data: { isArchived: false },
    });

    await tx.auditEvent.create({
      data: {
        userId,
        eventType: 'CLEAR_DATA',
        metadata: {
          deletedExpenses: deletedExpenses.count,
          deletedBudgets: deletedBudgets.count,
          deletedRecurring: deletedRecurring.count,
          deletedCustomCategories: deletedCustomCategories.count,
        },
        requestId,
      },
    });

    return {
      deletedExpenses: deletedExpenses.count,
      deletedBudgets: deletedBudgets.count,
      deletedRecurring: deletedRecurring.count,
      deletedCustomCategories: deletedCustomCategories.count,
    };
  });
}
