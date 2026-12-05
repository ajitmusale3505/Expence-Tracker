import {
  bigIntToSafeNumber,
  enumerateDateRange,
  getCurrentMonthInTimeZone,
  getMonthRange,
  getTodayInTimeZone,
  resolvePeriodRange,
  shiftMonth,
  sumMinorSafe,
  type AnalyticsSummaryResponse,
  type AnalyticsTrendsResponse,
  type CategoryBreakdownItem,
  type DailyTrendPoint,
  type MerchantSummaryItem,
  type MonthlyTrendPoint,
  type PaymentBreakdownItem,
  type PaymentMethod,
} from '@tracker/shared';
import { validationError } from '../lib/errors.js';
import {
  formatPgDateOnly,
  fromPrismaPaymentMethod,
  mapExpenseToDto,
  parsePgDateOnly,
} from '../lib/mappers.js';
import { prisma } from '../lib/prisma.js';

function calcSharePercent(partMinor: number, totalMinor: number): number {
  if (totalMinor <= 0) return 0;
  return Math.round((partMinor / totalMinor) * 1000) / 10;
}

export async function getAnalyticsSummary(
  userId: string,
  params: { preset: 'today' | '7d' | 'this_month' | 'last_month' | 'custom'; from?: string; to?: string }
): Promise<AnalyticsSummaryResponse> {
  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  const timezone = settings?.timezone ?? 'Asia/Kolkata';
  const currency = settings?.currency.trim() ?? 'INR';

  let period: ReturnType<typeof resolvePeriodRange>;
  try {
    period = resolvePeriodRange(params.preset, timezone, params.from, params.to);
  } catch (err) {
    throw validationError(err instanceof Error ? err.message : 'Invalid date range.');
  }

  const today = getTodayInTimeZone(timezone);
  const currentMonth = getCurrentMonthInTimeZone(timezone);
  const currentMonthRange = getMonthRange(currentMonth);

  const [periodRows, prevRows, todayAgg, monthAgg, overallBudget, recentRows] = await Promise.all([
    prisma.expense.findMany({
      where: {
        userId,
        deletedAt: null,
        expenseDate: {
          gte: parsePgDateOnly(period.from),
          lte: parsePgDateOnly(period.to),
        },
      },
      include: { category: { select: { name: true, colorToken: true, icon: true } } },
    }),
    prisma.expense.aggregate({
      where: {
        userId,
        deletedAt: null,
        expenseDate: {
          gte: parsePgDateOnly(period.previousFrom),
          lte: parsePgDateOnly(period.previousTo),
        },
      },
      _sum: { amountMinor: true },
    }),
    prisma.expense.aggregate({
      where: {
        userId,
        deletedAt: null,
        expenseDate: parsePgDateOnly(today),
      },
      _sum: { amountMinor: true },
    }),
    prisma.expense.aggregate({
      where: {
        userId,
        deletedAt: null,
        expenseDate: {
          gte: parsePgDateOnly(currentMonthRange.from),
          lte: parsePgDateOnly(currentMonthRange.to),
        },
      },
      _sum: { amountMinor: true },
    }),
    prisma.budget.findFirst({
      where: { userId, month: currentMonth, categoryId: null },
    }),
    prisma.expense.findMany({
      where: { userId, deletedAt: null },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: 8,
      include: { category: { select: { name: true, colorToken: true, icon: true } } },
    }),
  ]);

  const periodTotalMinor = sumMinorSafe(periodRows.map((r) => r.amountMinor));
  const previousPeriodTotalMinor = bigIntToSafeNumber(prevRows._sum.amountMinor ?? 0n);
  const todayTotalMinor = bigIntToSafeNumber(todayAgg._sum.amountMinor ?? 0n);
  const monthTotalMinor = bigIntToSafeNumber(monthAgg._sum.amountMinor ?? 0n);

  const dayTotals = new Map<string, bigint>();
  const categoryTotals = new Map<
    string,
    { categoryId: string; categoryName: string; colorToken: string; total: bigint; count: number }
  >();
  const paymentTotals = new Map<PaymentMethod, { total: bigint; count: number }>();
  const merchantTotals = new Map<string, { total: bigint; count: number }>();

  let highestSingleExpense: AnalyticsSummaryResponse['kpis']['highestSingleExpense'] = null;

  for (const row of periodRows) {
    const dateKey = formatPgDateOnly(row.expenseDate);
    dayTotals.set(dateKey, (dayTotals.get(dateKey) ?? 0n) + row.amountMinor);

    const catEntry = categoryTotals.get(row.categoryId) ?? {
      categoryId: row.categoryId,
      categoryName: row.category.name,
      colorToken: row.category.colorToken,
      total: 0n,
      count: 0,
    };
    catEntry.total += row.amountMinor;
    catEntry.count += 1;
    categoryTotals.set(row.categoryId, catEntry);

    const pm = fromPrismaPaymentMethod(row.paymentMethod);
    const pmEntry = paymentTotals.get(pm) ?? { total: 0n, count: 0 };
    pmEntry.total += row.amountMinor;
    pmEntry.count += 1;
    paymentTotals.set(pm, pmEntry);

    if (row.merchant && row.merchant.trim().length > 0) {
      const mKey = row.merchant.trim();
      const mEntry = merchantTotals.get(mKey) ?? { total: 0n, count: 0 };
      mEntry.total += row.amountMinor;
      mEntry.count += 1;
      merchantTotals.set(mKey, mEntry);
    }

    const rowMinor = bigIntToSafeNumber(row.amountMinor);
    if (!highestSingleExpense || rowMinor > highestSingleExpense.amountMinor) {
      highestSingleExpense = {
        id: row.id,
        itemName: row.itemName,
        expenseDate: dateKey,
        amountMinor: rowMinor,
      };
    }
  }

  let highestSpendingDay: AnalyticsSummaryResponse['kpis']['highestSpendingDay'] = null;
  for (const [date, totalBig] of dayTotals.entries()) {
    const totalMinor = bigIntToSafeNumber(totalBig);
    if (!highestSpendingDay || totalMinor > highestSpendingDay.totalMinor) {
      highestSpendingDay = { date, totalMinor };
    }
  }

  const activeDaysCount = dayTotals.size;
  const averagePerElapsedDayMinor =
    period.elapsedDays > 0 ? Math.round(periodTotalMinor / period.elapsedDays) : 0;
  const averagePerActiveDayMinor =
    activeDaysCount > 0 ? Math.round(periodTotalMinor / activeDaysCount) : 0;

  const periodDeltaMinor = periodTotalMinor - previousPeriodTotalMinor;
  const periodDeltaPercent =
    previousPeriodTotalMinor > 0
      ? Math.round((periodDeltaMinor / previousPeriodTotalMinor) * 1000) / 10
      : null;

  const overallBudgetLimitMinor = overallBudget ? bigIntToSafeNumber(overallBudget.limitMinor) : null;
  const overallBudgetRemainingMinor =
    overallBudgetLimitMinor !== null ? overallBudgetLimitMinor - monthTotalMinor : null;

  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(categoryTotals.values())
    .map((entry) => {
      const totalMinor = bigIntToSafeNumber(entry.total);
      return {
        categoryId: entry.categoryId,
        categoryName: entry.categoryName,
        colorToken: entry.colorToken,
        totalMinor,
        sharePercent: calcSharePercent(totalMinor, periodTotalMinor),
        transactionCount: entry.count,
      };
    })
    .sort((a, b) => b.totalMinor - a.totalMinor);

  const paymentMethodBreakdown: PaymentBreakdownItem[] = Array.from(paymentTotals.entries())
    .map(([paymentMethod, entry]) => {
      const totalMinor = bigIntToSafeNumber(entry.total);
      return {
        paymentMethod,
        totalMinor,
        sharePercent: calcSharePercent(totalMinor, periodTotalMinor),
        transactionCount: entry.count,
      };
    })
    .sort((a, b) => b.totalMinor - a.totalMinor);

  const topMerchants: MerchantSummaryItem[] = Array.from(merchantTotals.entries())
    .map(([merchant, entry]) => ({
      merchant,
      totalMinor: bigIntToSafeNumber(entry.total),
      transactionCount: entry.count,
    }))
    .sort((a, b) => b.totalMinor - a.totalMinor)
    .slice(0, 10);

  return {
    currency,
    timezone,
    period,
    kpis: {
      todayTotalMinor,
      monthTotalMinor,
      periodTotalMinor,
      periodTransactionCount: periodRows.length,
      activeDaysCount,
      averagePerElapsedDayMinor,
      averagePerActiveDayMinor,
      previousPeriodTotalMinor,
      periodDeltaMinor,
      periodDeltaPercent,
      overallBudgetLimitMinor,
      overallBudgetRemainingMinor,
      highestSpendingDay,
      highestSingleExpense,
    },
    categoryBreakdown,
    paymentMethodBreakdown,
    topMerchants,
    recentExpenses: recentRows.map(mapExpenseToDto),
  };
}

export async function getAnalyticsTrends(
  userId: string,
  params: {
    preset: 'today' | '7d' | 'this_month' | 'last_month' | 'custom';
    from?: string;
    to?: string;
    months: number;
  }
): Promise<AnalyticsTrendsResponse> {
  const settings = await prisma.userSettings.findUnique({ where: { userId } });
  const timezone = settings?.timezone ?? 'Asia/Kolkata';
  const currency = settings?.currency.trim() ?? 'INR';

  let period: ReturnType<typeof resolvePeriodRange>;
  try {
    period = resolvePeriodRange(params.preset, timezone, params.from, params.to);
  } catch (err) {
    throw validationError(err instanceof Error ? err.message : 'Invalid date range.');
  }

  const today = getTodayInTimeZone(timezone);
  const currentMonth = today.slice(0, 7);
  const startMonth = shiftMonth(currentMonth, -(params.months - 1));
  const startMonthRange = getMonthRange(startMonth);
  const endMonthRange = getMonthRange(currentMonth);

  const [dailyRows, monthlyRows] = await Promise.all([
    prisma.expense.findMany({
      where: {
        userId,
        deletedAt: null,
        expenseDate: {
          gte: parsePgDateOnly(period.from),
          lte: parsePgDateOnly(period.to),
        },
      },
      select: { expenseDate: true, amountMinor: true },
    }),
    prisma.expense.findMany({
      where: {
        userId,
        deletedAt: null,
        expenseDate: {
          gte: parsePgDateOnly(startMonthRange.from),
          lte: parsePgDateOnly(endMonthRange.to),
        },
      },
      select: { expenseDate: true, amountMinor: true },
    }),
  ]);

  const dailyMap = new Map<string, { total: bigint; count: number }>();
  for (const row of dailyRows) {
    const key = formatPgDateOnly(row.expenseDate);
    const cur = dailyMap.get(key) ?? { total: 0n, count: 0 };
    cur.total += row.amountMinor;
    cur.count += 1;
    dailyMap.set(key, cur);
  }

  const daily: DailyTrendPoint[] = enumerateDateRange(period.from, period.to).map((date) => {
    const entry = dailyMap.get(date);
    return {
      date,
      totalMinor: entry ? bigIntToSafeNumber(entry.total) : 0,
      transactionCount: entry?.count ?? 0,
    };
  });

  const monthlyMap = new Map<string, { total: bigint; count: number; max: bigint }>();
  for (const row of monthlyRows) {
    const monthKey = formatPgDateOnly(row.expenseDate).slice(0, 7);
    const cur = monthlyMap.get(monthKey) ?? { total: 0n, count: 0, max: 0n };
    cur.total += row.amountMinor;
    cur.count += 1;
    if (row.amountMinor > cur.max) cur.max = row.amountMinor;
    monthlyMap.set(monthKey, cur);
  }

  const monthly: MonthlyTrendPoint[] = [];
  for (let i = 0; i < params.months; i++) {
    const month = shiftMonth(startMonth, i);
    const mRange = getMonthRange(month);
    const elapsedEnd = mRange.to > today ? today : mRange.to;
    const elapsedDays =
      mRange.from > today
        ? 0
        : enumerateDateRange(mRange.from, elapsedEnd).length;
    const entry = monthlyMap.get(month);
    const totalMinor = entry ? bigIntToSafeNumber(entry.total) : 0;
    monthly.push({
      month,
      totalMinor,
      transactionCount: entry?.count ?? 0,
      elapsedDays,
      averagePerDayMinor: elapsedDays > 0 ? Math.round(totalMinor / elapsedDays) : 0,
      highestSingleMinor: entry ? bigIntToSafeNumber(entry.max) : 0,
    });
  }

  return { currency, daily, monthly };
}
