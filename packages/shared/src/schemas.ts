import { z } from 'zod';
import {
  DASHBOARD_RANGES,
  DATE_FORMATS,
  EXPENSE_SOURCES,
  PAYMENT_METHODS,
  RECURRENCE_INTERVALS,
  THEMES,
  WEEK_STARTS,
} from './constants.js';
import { isValidDateString, isValidMonthString, isValidTimeZone } from './dates.js';

export const uuidSchema = z.string().uuid('Invalid identifier format.');

export const safePositiveMinorSchema = z
  .number()
  .int('Amount must be an integer minor unit.')
  .positive('Amount must be greater than zero.')
  .refine((n) => Number.isSafeInteger(n), 'Amount exceeds safe integer range.');

export const dateStringSchema = z
  .string()
  .refine(isValidDateString, 'Date must be a valid YYYY-MM-DD value.');

export const monthStringSchema = z
  .string()
  .refine(isValidMonthString, 'Month must be in YYYY-MM format.');

export const currencyCodeSchema = z
  .string()
  .trim()
  .length(3, 'Currency must be a 3-letter ISO code.')
  .transform((v) => v.toUpperCase());

export const tagSchema = z
  .string()
  .trim()
  .min(1, 'Tag cannot be empty.')
  .max(40, 'Tag must be at most 40 characters.');

export const setupAccountSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(255).transform((v) => v.toLowerCase()),
  displayName: z.string().trim().min(1, 'Display name is required.').max(120),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters.')
    .max(128, 'Password must be at most 128 characters.'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Password is required.').max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z
    .string()
    .min(10, 'New password must be at least 10 characters.')
    .max(128, 'New password must be at most 128 characters.'),
});

export const createExpenseSchema = z.object({
  expenseDate: dateStringSchema,
  itemName: z.string().trim().min(1, 'Item name is required.').max(160, 'Item name max 160 characters.'),
  amountMinor: safePositiveMinorSchema,
  currency: currencyCodeSchema.optional(),
  categoryId: uuidSchema,
  paymentMethod: z.enum(PAYMENT_METHODS),
  quantity: z.number().positive('Quantity must be greater than zero.').max(1_000_000).optional().nullable(),
  unitPriceMinor: safePositiveMinorSchema.optional().nullable(),
  merchant: z.string().trim().max(160, 'Merchant max 160 characters.').optional().nullable(),
  notes: z.string().trim().max(2000, 'Notes max 2000 characters.').optional().nullable(),
  tags: z.array(tagSchema).max(20, 'Maximum 20 tags per expense.').optional().default([]),
  source: z.enum(EXPENSE_SOURCES).optional().default('manual'),
  advanceRecurringId: uuidSchema.optional(),
});

export const updateExpenseSchema = createExpenseSchema.partial().refine(
  (obj) => Object.keys(obj).length > 0,
  'At least one field must be provided for update.'
);

export const expenseListQuerySchema = z.object({
  q: z.string().trim().max(160).optional(),
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  categoryId: uuidSchema.optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  minMinor: z.coerce.number().int().nonnegative().optional(),
  maxMinor: z.coerce.number().int().positive().optional(),
  includeDeleted: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  sortBy: z
    .enum(['expenseDate', 'amountMinor', 'itemName', 'category', 'paymentMethod'])
    .optional()
    .default('expenseDate'),
  sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(25),
});

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required.').max(80, 'Category name max 80 characters.'),
  icon: z.string().trim().min(1).max(40).optional().default('tag'),
  colorToken: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code.')
    .optional()
    .default('#10b981'),
});

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    icon: z.string().trim().min(1).max(40).optional(),
    colorToken: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    isArchived: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, 'Provide at least one category field to update.');

export const upsertBudgetSchema = z.object({
  month: monthStringSchema,
  categoryId: uuidSchema.nullable().optional().default(null),
  limitMinor: safePositiveMinorSchema,
  currency: currencyCodeSchema.optional(),
});

export const createRecurringSchema = z.object({
  title: z.string().trim().min(1, 'Template name is required.').max(160),
  suggestedAmountMinor: safePositiveMinorSchema,
  currency: currencyCodeSchema.optional(),
  categoryId: uuidSchema,
  paymentMethod: z.enum(PAYMENT_METHODS),
  interval: z.enum(RECURRENCE_INTERVALS),
  nextDueDate: dateStringSchema,
  merchant: z.string().trim().max(160).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export const updateRecurringSchema = createRecurringSchema.partial();

export const updateSettingsSchema = z
  .object({
    currency: currencyCodeSchema.optional(),
    timezone: z
      .string()
      .trim()
      .refine(isValidTimeZone, 'Invalid IANA timezone identifier.')
      .optional(),
    weekStart: z.enum(WEEK_STARTS).optional(),
    dateFormat: z.enum(DATE_FORMATS).optional(),
    theme: z.enum(THEMES).optional(),
    defaultDashboardRange: z.enum(DASHBOARD_RANGES).optional(),
    defaultCategoryId: uuidSchema.nullable().optional(),
    defaultPaymentMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
    budgetWarningPct: z.number().int().min(1).max(99).optional(),
    budgetCriticalPct: z.number().int().min(2).max(100).optional(),
  })
  .refine(
    (obj) =>
      obj.budgetWarningPct === undefined ||
      obj.budgetCriticalPct === undefined ||
      obj.budgetCriticalPct > obj.budgetWarningPct,
    { message: 'Critical threshold must be greater than warning threshold.', path: ['budgetCriticalPct'] }
  );

export const clearDataSchema = z.object({
  password: z.string().min(1, 'Password is required.'),
  confirmation: z.literal('DELETE', {
    errorMap: () => ({ message: 'Type DELETE exactly to confirm.' }),
  }),
});

export const analyticsQuerySchema = z.object({
  preset: z.enum(DASHBOARD_RANGES).optional().default('this_month'),
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  months: z.coerce.number().int().refine((n) => n === 6 || n === 12, 'Months must be 6 or 12.').optional().default(6),
});
