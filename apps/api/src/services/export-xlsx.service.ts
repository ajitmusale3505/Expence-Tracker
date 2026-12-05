import ExcelJS from 'exceljs';
import {
  APP_VERSION,
  WORKBOOK_SCHEMA_VERSION,
  bigIntToSafeNumber,
  enumerateDateRange,
  getMonthRange,
  getTodayInTimeZone,
  minorToMajorNumber,
} from '@tracker/shared';
import {
  formatPgDateOnly,
  fromPrismaExpenseSource,
  fromPrismaPaymentMethod,
} from '../lib/mappers.js';
import { prisma } from '../lib/prisma.js';

function getMoneyNumFmt(currency: string): string {
  switch (currency.toUpperCase()) {
    case 'INR':
      return '₹#,##0.00';
    case 'USD':
      return '$#,##0.00';
    case 'EUR':
      return '€#,##0.00';
    case 'GBP':
      return '£#,##0.00';
    case 'JPY':
      return '¥#,##0';
    default:
      return '#,##0.00';
  }
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F766E' },
  };
  row.alignment = { vertical: 'middle', horizontal: 'left' };
  row.height = 24;
}

export async function generateExpensesWorkbookBuffer(
  userId: string,
  requestId?: string
): Promise<{ buffer: Buffer; transactionCount: number }> {
  const snapshot = await prisma.$transaction(
    async (tx) => {
      const [settings, expenses, budgets] = await Promise.all([
        tx.userSettings.findUnique({ where: { userId } }),
        tx.expense.findMany({
          where: { userId, deletedAt: null },
          include: { category: { select: { name: true } } },
          orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        }),
        tx.budget.findMany({
          where: { userId },
          include: { category: { select: { name: true } } },
          orderBy: [{ month: 'desc' }, { categoryId: 'asc' }],
        }),
      ]);

      await tx.auditEvent.create({
        data: {
          userId,
          eventType: 'EXPORT_XLSX',
          metadata: { transactionCount: expenses.length },
          requestId,
        },
      });

      return { settings, expenses, budgets };
    },
    { isolationLevel: 'RepeatableRead' }
  );

  const currency = snapshot.settings?.currency.trim() ?? 'INR';
  const timezone = snapshot.settings?.timezone ?? 'Asia/Kolkata';
  const today = getTodayInTimeZone(timezone);
  const moneyFmt = getMoneyNumFmt(currency);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Tracker Expense Manager';
  workbook.created = new Date();
  workbook.modified = new Date();

  // Sheet 1 — Transactions
  const txSheet = workbook.addWorksheet('Transactions', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  txSheet.columns = [
    { header: 'Expense ID', key: 'id', width: 38 },
    { header: 'Expense Date', key: 'expenseDate', width: 15 },
    { header: 'Item / Product', key: 'itemName', width: 28 },
    { header: 'Category', key: 'category', width: 22 },
    { header: 'Quantity', key: 'quantity', width: 12 },
    { header: 'Unit Price', key: 'unitPrice', width: 14 },
    { header: 'Total Amount', key: 'totalAmount', width: 16 },
    { header: 'Currency', key: 'currency', width: 10 },
    { header: 'Payment Method', key: 'paymentMethod', width: 16 },
    { header: 'Merchant', key: 'merchant', width: 22 },
    { header: 'Notes', key: 'notes', width: 34 },
    { header: 'Created At', key: 'createdAt', width: 24 },
    { header: 'Updated At', key: 'updatedAt', width: 24 },
    { header: 'Source', key: 'source', width: 18 },
  ];
  styleHeaderRow(txSheet.getRow(1));

  for (const exp of snapshot.expenses) {
    const expCurr = exp.currency.trim();
    const totalMinor = bigIntToSafeNumber(exp.amountMinor);
    const unitMinor =
      exp.unitPriceMinor !== null ? bigIntToSafeNumber(exp.unitPriceMinor) : null;

    const row = txSheet.addRow({
      id: exp.id,
      expenseDate: exp.expenseDate,
      itemName: exp.itemName,
      category: exp.category.name,
      quantity: exp.quantity !== null ? Number(exp.quantity) : null,
      unitPrice: unitMinor !== null ? minorToMajorNumber(unitMinor, expCurr) : null,
      totalAmount: minorToMajorNumber(totalMinor, expCurr),
      currency: expCurr,
      paymentMethod: fromPrismaPaymentMethod(exp.paymentMethod),
      merchant: exp.merchant ?? '',
      notes: exp.notes ?? '',
      createdAt: exp.createdAt,
      updatedAt: exp.updatedAt,
      source: fromPrismaExpenseSource(exp.source),
    });

    row.getCell('expenseDate').numFmt = 'yyyy-mm-dd';
    row.getCell('unitPrice').numFmt = getMoneyNumFmt(expCurr);
    row.getCell('totalAmount').numFmt = getMoneyNumFmt(expCurr);
    row.getCell('notes').alignment = { wrapText: true, vertical: 'top' };
    row.getCell('createdAt').numFmt = 'yyyy-mm-dd hh:mm:ss';
    row.getCell('updatedAt').numFmt = 'yyyy-mm-dd hh:mm:ss';
  }

  txSheet.autoFilter = {
    from: 'A1',
    to: `N${Math.max(1, snapshot.expenses.length + 1)}`,
  };

  // Aggregates for Summary Sheets from same snapshot
  const monthlyMap = new Map<
    string,
    { total: bigint; count: number; highest: bigint }
  >();
  const categoryMap = new Map<string, { total: bigint; count: number }>();
  const paymentMap = new Map<string, { total: bigint; count: number }>();
  const budgetActualMap = new Map<string, bigint>(); // key: `${month}::${categoryId ?? 'OVERALL'}`

  let grandTotalBig = 0n;
  for (const exp of snapshot.expenses) {
    const dateStr = formatPgDateOnly(exp.expenseDate);
    const month = dateStr.slice(0, 7);
    grandTotalBig += exp.amountMinor;

    const mEntry = monthlyMap.get(month) ?? { total: 0n, count: 0, highest: 0n };
    mEntry.total += exp.amountMinor;
    mEntry.count += 1;
    if (exp.amountMinor > mEntry.highest) mEntry.highest = exp.amountMinor;
    monthlyMap.set(month, mEntry);

    const cEntry = categoryMap.get(exp.category.name) ?? { total: 0n, count: 0 };
    cEntry.total += exp.amountMinor;
    cEntry.count += 1;
    categoryMap.set(exp.category.name, cEntry);

    const pmName = fromPrismaPaymentMethod(exp.paymentMethod);
    const pEntry = paymentMap.get(pmName) ?? { total: 0n, count: 0 };
    pEntry.total += exp.amountMinor;
    pEntry.count += 1;
    paymentMap.set(pmName, pEntry);

    const overallKey = `${month}::OVERALL`;
    budgetActualMap.set(overallKey, (budgetActualMap.get(overallKey) ?? 0n) + exp.amountMinor);
    const catKey = `${month}::${exp.categoryId}`;
    budgetActualMap.set(catKey, (budgetActualMap.get(catKey) ?? 0n) + exp.amountMinor);
  }

  const grandTotalMinor = bigIntToSafeNumber(grandTotalBig);
  const selectedPeriodLabel =
    snapshot.expenses.length > 0
      ? `${formatPgDateOnly(snapshot.expenses[snapshot.expenses.length - 1]!.expenseDate)} to ${formatPgDateOnly(snapshot.expenses[0]!.expenseDate)}`
      : 'All Time (No transactions)';

  // Sheet 2 — Monthly Summary
  const monthlySheet = workbook.addWorksheet('Monthly Summary', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  monthlySheet.columns = [
    { header: 'Month', key: 'month', width: 14 },
    { header: 'Total Expenses', key: 'total', width: 18 },
    { header: 'Calendar Days Elapsed', key: 'elapsedDays', width: 22 },
    { header: 'Average per Day', key: 'avgPerDay', width: 18 },
    { header: 'Transaction Count', key: 'count', width: 18 },
    { header: 'Highest Single Expense', key: 'highest', width: 22 },
  ];
  styleHeaderRow(monthlySheet.getRow(1));

  const sortedMonths = Array.from(monthlyMap.keys()).sort((a, b) => b.localeCompare(a));
  if (sortedMonths.length === 0) {
    monthlySheet.addRow({
      month: 'No data',
      total: 0,
      elapsedDays: 0,
      avgPerDay: 0,
      count: 0,
      highest: 0,
    });
  } else {
    for (const month of sortedMonths) {
      const entry = monthlyMap.get(month)!;
      const range = getMonthRange(month);
      const elapsedEnd = range.to > today ? today : range.to;
      const elapsedDays =
        range.from > today ? 0 : enumerateDateRange(range.from, elapsedEnd).length;
      const totalMinor = bigIntToSafeNumber(entry.total);
      const avgMinor = elapsedDays > 0 ? Math.round(totalMinor / elapsedDays) : 0;
      const highestMinor = bigIntToSafeNumber(entry.highest);

      const row = monthlySheet.addRow({
        month,
        total: minorToMajorNumber(totalMinor, currency),
        elapsedDays,
        avgPerDay: minorToMajorNumber(avgMinor, currency),
        count: entry.count,
        highest: minorToMajorNumber(highestMinor, currency),
      });
      row.getCell('total').numFmt = moneyFmt;
      row.getCell('avgPerDay').numFmt = moneyFmt;
      row.getCell('highest').numFmt = moneyFmt;
    }
  }

  // Sheet 3 — Category Summary
  const catSheet = workbook.addWorksheet('Category Summary', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  catSheet.columns = [
    { header: 'Selected Period', key: 'period', width: 26 },
    { header: 'Category', key: 'category', width: 24 },
    { header: 'Total Amount', key: 'total', width: 18 },
    { header: 'Share of Total', key: 'share', width: 16 },
    { header: 'Transaction Count', key: 'count', width: 18 },
  ];
  styleHeaderRow(catSheet.getRow(1));

  if (categoryMap.size === 0) {
    catSheet.addRow({
      period: selectedPeriodLabel,
      category: 'No expenses recorded yet',
      total: 0,
      share: 0,
      count: 0,
    });
  } else {
    const sortedCats = Array.from(categoryMap.entries()).sort((a, b) =>
      b[1].total > a[1].total ? 1 : b[1].total < a[1].total ? -1 : 0
    );
    for (const [category, entry] of sortedCats) {
      const totalMinor = bigIntToSafeNumber(entry.total);
      const row = catSheet.addRow({
        period: selectedPeriodLabel,
        category,
        total: minorToMajorNumber(totalMinor, currency),
        share: grandTotalMinor > 0 ? totalMinor / grandTotalMinor : 0,
        count: entry.count,
      });
      row.getCell('total').numFmt = moneyFmt;
      row.getCell('share').numFmt = '0.0%';
    }
  }

  // Sheet 4 — Payment Methods
  const pmSheet = workbook.addWorksheet('Payment Methods', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  pmSheet.columns = [
    { header: 'Selected Period', key: 'period', width: 26 },
    { header: 'Payment Method', key: 'paymentMethod', width: 22 },
    { header: 'Total Amount', key: 'total', width: 18 },
    { header: 'Share of Total', key: 'share', width: 16 },
    { header: 'Transaction Count', key: 'count', width: 18 },
  ];
  styleHeaderRow(pmSheet.getRow(1));

  if (paymentMap.size === 0) {
    pmSheet.addRow({
      period: selectedPeriodLabel,
      paymentMethod: 'No expenses recorded yet',
      total: 0,
      share: 0,
      count: 0,
    });
  } else {
    const sortedPms = Array.from(paymentMap.entries()).sort((a, b) =>
      b[1].total > a[1].total ? 1 : b[1].total < a[1].total ? -1 : 0
    );
    for (const [paymentMethod, entry] of sortedPms) {
      const totalMinor = bigIntToSafeNumber(entry.total);
      const row = pmSheet.addRow({
        period: selectedPeriodLabel,
        paymentMethod,
        total: minorToMajorNumber(totalMinor, currency),
        share: grandTotalMinor > 0 ? totalMinor / grandTotalMinor : 0,
        count: entry.count,
      });
      row.getCell('total').numFmt = moneyFmt;
      row.getCell('share').numFmt = '0.0%';
    }
  }

  // Sheet 5 — Budgets
  const budgetSheet = workbook.addWorksheet('Budgets', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  budgetSheet.columns = [
    { header: 'Month', key: 'month', width: 14 },
    { header: 'Category / Scope', key: 'scope', width: 24 },
    { header: 'Budget Limit', key: 'limit', width: 18 },
    { header: 'Actual Spend', key: 'actual', width: 18 },
    { header: 'Remaining', key: 'remaining', width: 18 },
    { header: 'Status', key: 'status', width: 16 },
  ];
  styleHeaderRow(budgetSheet.getRow(1));

  const warningPct = snapshot.settings?.budgetWarningPct ?? 75;
  const criticalPct = snapshot.settings?.budgetCriticalPct ?? 90;

  if (snapshot.budgets.length === 0) {
    budgetSheet.addRow({
      month: '-',
      scope: 'No budgets configured yet',
      limit: null,
      actual: null,
      remaining: null,
      status: 'Unconfigured',
    });
  } else {
    for (const b of snapshot.budgets) {
      const key = `${b.month}::${b.categoryId ?? 'OVERALL'}`;
      const actualMinor = bigIntToSafeNumber(budgetActualMap.get(key) ?? 0n);
      const limitMinor = bigIntToSafeNumber(b.limitMinor);
      const remainingMinor = limitMinor - actualMinor;
      const pct = limitMinor > 0 ? (actualMinor / limitMinor) * 100 : 0;
      const status =
        pct >= 100 ? 'Over Budget' : pct >= criticalPct ? 'Critical' : pct >= warningPct ? 'Warning' : 'On Track';
      const bCurr = b.currency.trim();
      const row = budgetSheet.addRow({
        month: b.month,
        scope: b.category?.name ?? 'Overall',
        limit: minorToMajorNumber(limitMinor, bCurr),
        actual: minorToMajorNumber(actualMinor, bCurr),
        remaining: minorToMajorNumber(remainingMinor, bCurr),
        status,
      });
      row.getCell('limit').numFmt = getMoneyNumFmt(bCurr);
      row.getCell('actual').numFmt = getMoneyNumFmt(bCurr);
      row.getCell('remaining').numFmt = getMoneyNumFmt(bCurr);
    }
  }

  // Sheet 6 — App Metadata
  const metaSheet = workbook.addWorksheet('App Metadata');
  metaSheet.columns = [
    { header: 'Key', key: 'key', width: 28 },
    { header: 'Value', key: 'value', width: 64 },
  ];
  styleHeaderRow(metaSheet.getRow(1));
  metaSheet.addRows([
    { key: 'Workbook Schema Version', value: WORKBOOK_SCHEMA_VERSION },
    { key: 'App Version', value: APP_VERSION },
    { key: 'Generated At (UTC)', value: new Date().toISOString() },
    { key: 'Default Currency', value: currency },
    { key: 'Configured Timezone', value: timezone },
    { key: 'Transaction Count', value: snapshot.expenses.length },
    {
      key: 'Authoritative Source Note',
      value:
        'PostgreSQL 17 is the live source of truth. Manual edits to this workbook are not synced automatically.',
    },
  ]);

  const rawBuffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(rawBuffer),
    transactionCount: snapshot.expenses.length,
  };
}
