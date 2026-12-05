export const PAYMENT_METHODS = [
  'UPI',
  'Cash',
  'Debit card',
  'Credit card',
  'Net banking',
  'Wallet',
  'Bank transfer',
  'Other',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const EXPENSE_SOURCES = ['manual', 'recurring-template', 'import'] as const;
export type ExpenseSource = (typeof EXPENSE_SOURCES)[number];

export const RECURRENCE_INTERVALS = ['weekly', 'monthly', 'yearly'] as const;
export type RecurrenceInterval = (typeof RECURRENCE_INTERVALS)[number];

export const THEMES = ['light', 'dark', 'system'] as const;
export type ThemePreference = (typeof THEMES)[number];

export const WEEK_STARTS = ['monday', 'sunday'] as const;
export type WeekStart = (typeof WEEK_STARTS)[number];

export const DATE_FORMATS = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

export const DASHBOARD_RANGES = ['today', '7d', 'this_month', 'last_month', 'custom'] as const;
export type DashboardRangePreset = (typeof DASHBOARD_RANGES)[number];

export interface DefaultCategorySeed {
  name: string;
  icon: string;
  colorToken: string;
}

export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  { name: 'Food & groceries', icon: 'utensils', colorToken: '#10b981' },
  { name: 'Transport', icon: 'car', colorToken: '#0ea5e9' },
  { name: 'Shopping', icon: 'shopping-bag', colorToken: '#8b5cf6' },
  { name: 'Bills & utilities', icon: 'receipt', colorToken: '#f59e0b' },
  { name: 'Rent & housing', icon: 'home', colorToken: '#6366f1' },
  { name: 'Health', icon: 'heart-pulse', colorToken: '#ef4444' },
  { name: 'Education', icon: 'graduation-cap', colorToken: '#3b82f6' },
  { name: 'Entertainment', icon: 'film', colorToken: '#ec4899' },
  { name: 'Personal care', icon: 'sparkles', colorToken: '#14b8a6' },
  { name: 'Travel', icon: 'plane', colorToken: '#06b6d4' },
  { name: 'Gifts & donations', icon: 'gift', colorToken: '#f97316' },
  { name: 'Subscriptions', icon: 'repeat', colorToken: '#a855f7' },
  { name: 'Household', icon: 'sofa', colorToken: '#84cc16' },
  { name: 'Other', icon: 'circle-dot', colorToken: '#64748b' },
] as const;

export const APP_VERSION = '1.0.0';
export const WORKBOOK_FILENAME = 'ExpenseTracker.xlsx';
export const WORKBOOK_SCHEMA_VERSION = '1.0';
export const BACKUP_FORMAT_VERSION = '1.0';
