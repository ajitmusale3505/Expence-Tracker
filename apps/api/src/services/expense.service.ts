import { Prisma } from '@prisma/client';
import {
  advanceByRecurrence,
  bigIntToSafeNumber,
  type ExpenseSource,
  type PaginatedExpensesResponse,
  type PaymentMethod,
  type RecurrenceInterval,
} from '@tracker/shared';
import { notFoundError, validationError } from '../lib/errors.js';
import {
  formatPgDateOnly,
  mapExpenseToDto,
  parsePgDateOnly,
  toPrismaExpenseSource,
  toPrismaPaymentMethod,
} from '../lib/mappers.js';
import { prisma } from '../lib/prisma.js';
import { categoryRepository } from '../repositories/category.repository.js';
import { expenseRepository, type ExpenseQueryFilters } from '../repositories/expense.repository.js';

export interface CreateExpenseInput {
  expenseDate: string;
  itemName: string;
  amountMinor: number;
  currency?: string;
  categoryId: string;
  paymentMethod: PaymentMethod;
  quantity?: number | null;
  unitPriceMinor?: number | null;
  merchant?: string | null;
  notes?: string | null;
  tags?: string[];
  source?: ExpenseSource;
  advanceRecurringId?: string;
}

export async function listExpenses(filters: ExpenseQueryFilters): Promise<PaginatedExpensesResponse> {
  if (filters.from && filters.to && filters.from > filters.to) {
    throw validationError('Start date must be on or before end date.', {
      from: 'Start date must be on or before end date.',
    });
  }
  if (
    filters.minMinor !== undefined &&
    filters.maxMinor !== undefined &&
    filters.minMinor > filters.maxMinor
  ) {
    throw validationError('Minimum amount cannot exceed maximum amount.', {
      minMinor: 'Minimum amount cannot exceed maximum amount.',
    });
  }

  const [result, settings] = await Promise.all([
    expenseRepository.listFiltered(filters),
    prisma.userSettings.findUnique({
      where: { userId: filters.userId },
      select: { currency: true },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(result.filteredCount / filters.pageSize));

  return {
    items: result.items.map(mapExpenseToDto),
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      totalItems: result.filteredCount,
      totalPages,
    },
    filteredTotalMinor: bigIntToSafeNumber(result.filteredTotalMinor, 'filteredTotalMinor'),
    filteredCount: result.filteredCount,
    currency: settings?.currency.trim() ?? 'INR',
  };
}

export async function getExpenseById(userId: string, expenseId: string) {
  const row = await expenseRepository.findOwnedById(userId, expenseId, false);
  if (!row) {
    throw notFoundError('Expense not found.');
  }
  return mapExpenseToDto(row);
}

export async function createExpense(userId: string, input: CreateExpenseInput) {
  const category = await categoryRepository.findOwnedById(userId, input.categoryId);
  if (!category) {
    throw validationError('Selected category is invalid.', {
      categoryId: 'Select a valid category owned by your account.',
    });
  }

  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: { currency: true },
  });
  const currency = (input.currency ?? settings?.currency ?? 'INR').trim().toUpperCase();

  const created = await prisma.$transaction(async (tx) => {
    const expense = await tx.expense.create({
      data: {
        userId,
        expenseDate: parsePgDateOnly(input.expenseDate),
        itemName: input.itemName.trim(),
        amountMinor: BigInt(input.amountMinor),
        currency,
        categoryId: category.id,
        paymentMethod: toPrismaPaymentMethod(input.paymentMethod),
        quantity:
          input.quantity !== undefined && input.quantity !== null
            ? new Prisma.Decimal(input.quantity)
            : null,
        unitPriceMinor:
          input.unitPriceMinor !== undefined && input.unitPriceMinor !== null
            ? BigInt(input.unitPriceMinor)
            : null,
        merchant: input.merchant?.trim() || null,
        notes: input.notes?.trim() || null,
        tags: (input.tags ?? []).map((t) => t.trim()).filter(Boolean),
        source: toPrismaExpenseSource(input.source ?? 'manual'),
      },
      include: {
        category: { select: { name: true, colorToken: true, icon: true } },
      },
    });

    if (input.advanceRecurringId) {
      const tpl = await tx.recurringExpenseTemplate.findFirst({
        where: { id: input.advanceRecurringId, userId },
      });
      if (tpl) {
        const nextDue = advanceByRecurrence(
          formatPgDateOnly(tpl.nextDueDate),
          tpl.interval as RecurrenceInterval
        );
        await tx.recurringExpenseTemplate.update({
          where: { id: tpl.id },
          data: { nextDueDate: parsePgDateOnly(nextDue) },
        });
      }
    }

    return expense;
  });

  return mapExpenseToDto(created);
}

export async function updateExpense(
  userId: string,
  expenseId: string,
  input: Partial<CreateExpenseInput>
) {
  const existing = await expenseRepository.findOwnedById(userId, expenseId, false);
  if (!existing) {
    throw notFoundError('Expense not found.');
  }

  if (input.categoryId !== undefined) {
    const category = await categoryRepository.findOwnedById(userId, input.categoryId);
    if (!category) {
      throw validationError('Selected category is invalid.', {
        categoryId: 'Select a valid category owned by your account.',
      });
    }
  }

  const updated = await prisma.expense.update({
    where: { id: existing.id },
    data: {
      ...(input.expenseDate !== undefined
        ? { expenseDate: parsePgDateOnly(input.expenseDate) }
        : {}),
      ...(input.itemName !== undefined ? { itemName: input.itemName.trim() } : {}),
      ...(input.amountMinor !== undefined ? { amountMinor: BigInt(input.amountMinor) } : {}),
      ...(input.currency !== undefined ? { currency: input.currency.trim().toUpperCase() } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
      ...(input.paymentMethod !== undefined
        ? { paymentMethod: toPrismaPaymentMethod(input.paymentMethod) }
        : {}),
      ...(input.quantity !== undefined
        ? {
            quantity:
              input.quantity !== null ? new Prisma.Decimal(input.quantity) : null,
          }
        : {}),
      ...(input.unitPriceMinor !== undefined
        ? {
            unitPriceMinor:
              input.unitPriceMinor !== null ? BigInt(input.unitPriceMinor) : null,
          }
        : {}),
      ...(input.merchant !== undefined ? { merchant: input.merchant?.trim() || null } : {}),
      ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
      ...(input.tags !== undefined
        ? { tags: input.tags.map((t) => t.trim()).filter(Boolean) }
        : {}),
    },
    include: {
      category: { select: { name: true, colorToken: true, icon: true } },
    },
  });

  return mapExpenseToDto(updated);
}

export async function softDeleteExpense(userId: string, expenseId: string) {
  const existing = await expenseRepository.findOwnedById(userId, expenseId, false);
  if (!existing) {
    throw notFoundError('Expense not found.');
  }

  const deletedAt = new Date();
  await prisma.expense.update({
    where: { id: existing.id },
    data: { deletedAt },
  });

  return { id: existing.id, deletedAt: deletedAt.toISOString() };
}

export async function restoreExpense(userId: string, expenseId: string) {
  const existing = await expenseRepository.findOwnedById(userId, expenseId, true);
  if (!existing || existing.deletedAt === null) {
    throw notFoundError('Deleted expense not found.');
  }

  const restored = await prisma.expense.update({
    where: { id: existing.id },
    data: { deletedAt: null },
    include: {
      category: { select: { name: true, colorToken: true, icon: true } },
    },
  });

  return mapExpenseToDto(restored);
}
