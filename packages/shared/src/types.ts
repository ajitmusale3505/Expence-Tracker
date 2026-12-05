import type {
  DashboardRangePreset,
  DateFormat,
  ExpenseSource,
  PaymentMethod,
  RecurrenceInterval,
  ThemePreference,
  WeekStart,
} from './constants.js';

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
    requestId?: string;
  };
}

export interface UserDto {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface UserSettingsDto {
  currency: string;
  timezone: string;
  weekStart: WeekStart;
  dateFormat: DateFormat;
  theme: ThemePreference;
  defaultDashboardRange: DashboardRangePreset;
  defaultCategoryId: string | null;
  defaultPaymentMethod: PaymentMethod | null;
  budgetWarningPct: number;
  budgetCriticalPct: number;
}

export interface ExpenseCategoryDto {
  id: string;
  name: string;
  icon: string;
  colorToken: string;
  isDefault: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseDto {
  id: string;
  expenseDate: string;
  itemName: string;
  amountMinor: number;
  currency: string;
  categoryId: string;
  categoryName?: string;
  categoryColor?: string;
  categoryIcon?: string;
  paymentMethod: PaymentMethod;
  quantity?: number;
  unitPriceMinor?: number;
  merchant?: string;
  notes?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  source: ExpenseSource;
}

export interface PaginatedExpensesResponse {
  items: ExpenseDto[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  filteredTotalMinor: number;
  filteredCount: number;
  currency: string;
}

export interface BudgetDto {
  id: string;
  month: string;
  categoryId: string | null;
  categoryName: string | null;
  limitMinor: number;
  spentMinor: number;
  remainingMinor: number;
  percentUsed: number;
  status: 'ok' | 'warning' | 'critical' | 'exceeded';
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringExpenseTemplateDto {
  id: string;
  title: string;
  suggestedAmountMinor: number;
  currency: string;
  categoryId: string;
  categoryName?: string;
  paymentMethod: PaymentMethod;
  interval: RecurrenceInterval;
  nextDueDate: string;
  dueStatus: 'overdue' | 'due_today' | 'upcoming' | 'inactive';
  merchant?: string;
  notes?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  colorToken: string;
  totalMinor: number;
  sharePercent: number;
  transactionCount: number;
}

export interface PaymentBreakdownItem {
  paymentMethod: PaymentMethod;
  totalMinor: number;
  sharePercent: number;
  transactionCount: number;
}

export interface MerchantSummaryItem {
  merchant: string;
  totalMinor: number;
  transactionCount: number;
}

export interface AnalyticsSummaryResponse {
  currency: string;
  timezone: string;
  period: {
    preset: DashboardRangePreset;
    from: string;
    to: string;
    elapsedDays: number;
    totalDays: number;
    previousFrom: string;
    previousTo: string;
  };
  kpis: {
    todayTotalMinor: number;
    monthTotalMinor: number;
    periodTotalMinor: number;
    periodTransactionCount: number;
    activeDaysCount: number;
    averagePerElapsedDayMinor: number;
    averagePerActiveDayMinor: number;
    previousPeriodTotalMinor: number;
    periodDeltaMinor: number;
    periodDeltaPercent: number | null;
    overallBudgetLimitMinor: number | null;
    overallBudgetRemainingMinor: number | null;
    highestSpendingDay: { date: string; totalMinor: number } | null;
    highestSingleExpense: { id: string; itemName: string; expenseDate: string; amountMinor: number } | null;
  };
  categoryBreakdown: CategoryBreakdownItem[];
  paymentMethodBreakdown: PaymentBreakdownItem[];
  topMerchants: MerchantSummaryItem[];
  recentExpenses: ExpenseDto[];
}

export interface DailyTrendPoint {
  date: string;
  totalMinor: number;
  transactionCount: number;
}

export interface MonthlyTrendPoint {
  month: string;
  totalMinor: number;
  transactionCount: number;
  elapsedDays: number;
  averagePerDayMinor: number;
  highestSingleMinor: number;
}

export interface AnalyticsTrendsResponse {
  currency: string;
  daily: DailyTrendPoint[];
  monthly: MonthlyTrendPoint[];
}

export interface ImportPreviewItem {
  rowNumber: number;
  id?: string;
  expenseDate?: string;
  itemName?: string;
  amountMinor?: number;
  categoryName?: string;
  status: 'new' | 'duplicate' | 'conflicting' | 'invalid';
  reason?: string;
}

export interface ImportPreviewResponse {
  format: 'json' | 'xlsx';
  formatVersion: string;
  dateRange: { from: string | null; to: string | null };
  counts: {
    totalExpenses: number;
    newCount: number;
    duplicateCount: number;
    conflictingCount: number;
    invalidCount: number;
    categoriesCount: number;
    budgetsCount: number;
    recurringCount: number;
  };
  items: ImportPreviewItem[];
  errors: Array<{ rowNumber: number; message: string }>;
}

export interface ImportCommitResponse {
  mode: 'merge' | 'replace';
  inserted: number;
  updated: number;
  skipped: number;
  categoriesCreated: number;
  budgetsImported: number;
  recurringImported: number;
}
