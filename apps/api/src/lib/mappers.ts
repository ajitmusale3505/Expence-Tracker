import {
  ExpenseSource as PrismaExpenseSource,
  PaymentMethod as PrismaPaymentMethod,
  RecurrenceInterval as PrismaRecurrenceInterval,
  type Category,
  type Expense,
  type RecurringExpenseTemplate,
  type User,
  type UserSettings,
} from '@prisma/client';
import {
  bigIntToSafeNumber,
  getTodayInTimeZone,
  type DashboardRangePreset,
  type DateFormat,
  type ExpenseCategoryDto,
  type ExpenseDto,
  type ExpenseSource,
  type PaymentMethod,
  type RecurrenceInterval,
  type RecurringExpenseTemplateDto,
  type ThemePreference,
  type UserDto,
  type UserSettingsDto,
  type WeekStart,
} from '@tracker/shared';

const PRISMA_TO_PAYMENT: Record<PrismaPaymentMethod, PaymentMethod> = {
  UPI: 'UPI',
  Cash: 'Cash',
  DebitCard: 'Debit card',
  CreditCard: 'Credit card',
  NetBanking: 'Net banking',
  Wallet: 'Wallet',
  BankTransfer: 'Bank transfer',
  Other: 'Other',
};

const PAYMENT_TO_PRISMA: Record<PaymentMethod, PrismaPaymentMethod> = {
  UPI: PrismaPaymentMethod.UPI,
  Cash: PrismaPaymentMethod.Cash,
  'Debit card': PrismaPaymentMethod.DebitCard,
  'Credit card': PrismaPaymentMethod.CreditCard,
  'Net banking': PrismaPaymentMethod.NetBanking,
  Wallet: PrismaPaymentMethod.Wallet,
  'Bank transfer': PrismaPaymentMethod.BankTransfer,
  Other: PrismaPaymentMethod.Other,
};

const PRISMA_TO_SOURCE: Record<PrismaExpenseSource, ExpenseSource> = {
  manual: 'manual',
  recurringTemplate: 'recurring-template',
  import: 'import',
};

const SOURCE_TO_PRISMA: Record<ExpenseSource, PrismaExpenseSource> = {
  manual: PrismaExpenseSource.manual,
  'recurring-template': PrismaExpenseSource.recurringTemplate,
  import: PrismaExpenseSource.import,
};

export function toPrismaPaymentMethod(value: PaymentMethod): PrismaPaymentMethod {
  return PAYMENT_TO_PRISMA[value];
}

export function fromPrismaPaymentMethod(value: PrismaPaymentMethod): PaymentMethod {
  return PRISMA_TO_PAYMENT[value];
}

export function toPrismaExpenseSource(value: ExpenseSource): PrismaExpenseSource {
  return SOURCE_TO_PRISMA[value];
}

export function fromPrismaExpenseSource(value: PrismaExpenseSource): ExpenseSource {
  return PRISMA_TO_SOURCE[value];
}

export function toPrismaRecurrenceInterval(value: RecurrenceInterval): PrismaRecurrenceInterval {
  return value as PrismaRecurrenceInterval;
}

export function formatPgDateOnly(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parsePgDateOnly(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

export function mapUserToDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    createdAt: user.createdAt.toISOString(),
  };
}

export function mapSettingsToDto(settings: UserSettings): UserSettingsDto {
  return {
    currency: settings.currency.trim(),
    timezone: settings.timezone,
    weekStart: settings.weekStart as WeekStart,
    dateFormat: settings.dateFormat as DateFormat,
    theme: settings.theme as ThemePreference,
    defaultDashboardRange: settings.defaultDashboardRange as DashboardRangePreset,
    defaultCategoryId: settings.defaultCategoryId,
    defaultPaymentMethod: settings.defaultPaymentMethod
      ? fromPrismaPaymentMethod(settings.defaultPaymentMethod)
      : null,
    budgetWarningPct: settings.budgetWarningPct,
    budgetCriticalPct: settings.budgetCriticalPct,
  };
}

export function mapCategoryToDto(category: Category): ExpenseCategoryDto {
  return {
    id: category.id,
    name: category.name,
    icon: category.icon,
    colorToken: category.colorToken,
    isDefault: category.isDefault,
    isArchived: category.isArchived,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

export function mapExpenseToDto(
  expense: Expense & { category?: Pick<Category, 'name' | 'colorToken' | 'icon'> | null }
): ExpenseDto {
  return {
    id: expense.id,
    expenseDate: formatPgDateOnly(expense.expenseDate),
    itemName: expense.itemName,
    amountMinor: bigIntToSafeNumber(expense.amountMinor, 'amountMinor'),
    currency: expense.currency.trim(),
    categoryId: expense.categoryId,
    categoryName: expense.category?.name,
    categoryColor: expense.category?.colorToken,
    categoryIcon: expense.category?.icon,
    paymentMethod: fromPrismaPaymentMethod(expense.paymentMethod),
    quantity: expense.quantity !== null ? Number(expense.quantity) : undefined,
    unitPriceMinor:
      expense.unitPriceMinor !== null
        ? bigIntToSafeNumber(expense.unitPriceMinor, 'unitPriceMinor')
        : undefined,
    merchant: expense.merchant ?? undefined,
    notes: expense.notes ?? undefined,
    tags: expense.tags,
    createdAt: expense.createdAt.toISOString(),
    updatedAt: expense.updatedAt.toISOString(),
    deletedAt: expense.deletedAt ? expense.deletedAt.toISOString() : null,
    source: fromPrismaExpenseSource(expense.source),
  };
}

export function mapRecurringToDto(
  tpl: RecurringExpenseTemplate & { category?: Pick<Category, 'name'> | null },
  timeZone = 'Asia/Kolkata'
): RecurringExpenseTemplateDto {
  const nextDueDate = formatPgDateOnly(tpl.nextDueDate);
  const today = getTodayInTimeZone(timeZone);
  let dueStatus: RecurringExpenseTemplateDto['dueStatus'] = 'upcoming';
  if (!tpl.isActive) {
    dueStatus = 'inactive';
  } else if (nextDueDate < today) {
    dueStatus = 'overdue';
  } else if (nextDueDate === today) {
    dueStatus = 'due_today';
  }

  return {
    id: tpl.id,
    title: tpl.title,
    suggestedAmountMinor: bigIntToSafeNumber(tpl.suggestedAmountMinor, 'suggestedAmountMinor'),
    currency: tpl.currency.trim(),
    categoryId: tpl.categoryId,
    categoryName: tpl.category?.name,
    paymentMethod: fromPrismaPaymentMethod(tpl.paymentMethod),
    interval: tpl.interval as RecurrenceInterval,
    nextDueDate,
    dueStatus,
    merchant: tpl.merchant ?? undefined,
    notes: tpl.notes ?? undefined,
    isActive: tpl.isActive,
    createdAt: tpl.createdAt.toISOString(),
    updatedAt: tpl.updatedAt.toISOString(),
  };
}
