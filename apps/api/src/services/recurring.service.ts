import type { PaymentMethod, RecurrenceInterval } from '@tracker/shared';
import { notFoundError, validationError } from '../lib/errors.js';
import {
  mapRecurringToDto,
  parsePgDateOnly,
  toPrismaPaymentMethod,
  toPrismaRecurrenceInterval,
} from '../lib/mappers.js';
import { prisma } from '../lib/prisma.js';
import { categoryRepository } from '../repositories/category.repository.js';

export interface CreateRecurringInput {
  title: string;
  suggestedAmountMinor: number;
  currency?: string;
  categoryId: string;
  paymentMethod: PaymentMethod;
  interval: RecurrenceInterval;
  nextDueDate: string;
  merchant?: string | null;
  notes?: string | null;
  isActive?: boolean;
}

export async function listRecurringTemplates(userId: string) {
  const [rows, settings] = await Promise.all([
    prisma.recurringExpenseTemplate.findMany({
      where: { userId },
      include: { category: { select: { name: true } } },
      orderBy: [{ isActive: 'desc' }, { nextDueDate: 'asc' }, { title: 'asc' }],
    }),
    prisma.userSettings.findUnique({ where: { userId }, select: { timezone: true } }),
  ]);

  const tz = settings?.timezone ?? 'Asia/Kolkata';
  return rows.map((r) => mapRecurringToDto(r, tz));
}

export async function createRecurringTemplate(userId: string, input: CreateRecurringInput) {
  const category = await categoryRepository.findOwnedById(userId, input.categoryId);
  if (!category) {
    throw validationError('Selected category is invalid.', { categoryId: 'Category not found.' });
  }

  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: { currency: true, timezone: true },
  });
  const currency = (input.currency ?? settings?.currency ?? 'INR').trim().toUpperCase();

  const created = await prisma.recurringExpenseTemplate.create({
    data: {
      userId,
      title: input.title.trim(),
      suggestedAmountMinor: BigInt(input.suggestedAmountMinor),
      currency,
      categoryId: category.id,
      paymentMethod: toPrismaPaymentMethod(input.paymentMethod),
      interval: toPrismaRecurrenceInterval(input.interval),
      nextDueDate: parsePgDateOnly(input.nextDueDate),
      merchant: input.merchant?.trim() || null,
      notes: input.notes?.trim() || null,
      isActive: input.isActive ?? true,
    },
    include: { category: { select: { name: true } } },
  });

  return mapRecurringToDto(created, settings?.timezone ?? 'Asia/Kolkata');
}

export async function updateRecurringTemplate(
  userId: string,
  templateId: string,
  input: Partial<CreateRecurringInput>
) {
  const existing = await prisma.recurringExpenseTemplate.findFirst({
    where: { id: templateId, userId },
  });
  if (!existing) {
    throw notFoundError('Recurring template not found.');
  }

  if (input.categoryId !== undefined) {
    const category = await categoryRepository.findOwnedById(userId, input.categoryId);
    if (!category) {
      throw validationError('Selected category is invalid.', { categoryId: 'Category not found.' });
    }
  }

  const settings = await prisma.userSettings.findUnique({
    where: { userId },
    select: { timezone: true },
  });

  const updated = await prisma.recurringExpenseTemplate.update({
    where: { id: existing.id },
    data: {
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.suggestedAmountMinor !== undefined
        ? { suggestedAmountMinor: BigInt(input.suggestedAmountMinor) }
        : {}),
      ...(input.currency !== undefined ? { currency: input.currency.trim().toUpperCase() } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
      ...(input.paymentMethod !== undefined
        ? { paymentMethod: toPrismaPaymentMethod(input.paymentMethod) }
        : {}),
      ...(input.interval !== undefined
        ? { interval: toPrismaRecurrenceInterval(input.interval) }
        : {}),
      ...(input.nextDueDate !== undefined ? { nextDueDate: parsePgDateOnly(input.nextDueDate) } : {}),
      ...(input.merchant !== undefined ? { merchant: input.merchant?.trim() || null } : {}),
      ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    include: { category: { select: { name: true } } },
  });

  return mapRecurringToDto(updated, settings?.timezone ?? 'Asia/Kolkata');
}

export async function deleteRecurringTemplate(userId: string, templateId: string) {
  const existing = await prisma.recurringExpenseTemplate.findFirst({
    where: { id: templateId, userId },
  });
  if (!existing) {
    throw notFoundError('Recurring template not found.');
  }
  await prisma.recurringExpenseTemplate.delete({ where: { id: existing.id } });
  return { id: existing.id };
}
