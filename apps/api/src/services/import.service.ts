import { Prisma } from '@prisma/client';
import ExcelJS from 'exceljs';
import {
  BACKUP_FORMAT_VERSION,
  EXPENSE_SOURCES,
  PAYMENT_METHODS,
  RECURRENCE_INTERVALS,
  bigIntToSafeNumber,
  isValidDateString,
  isValidMonthString,
  parseMajorToMinor,
  type ExpenseSource,
  type ImportCommitResponse,
  type ImportPreviewItem,
  type ImportPreviewResponse,
  type PaymentMethod,
  type RecurrenceInterval,
} from '@tracker/shared';
import { z } from 'zod';
import { unauthenticatedError, validationError } from '../lib/errors.js';
import {
  formatPgDateOnly,
  fromPrismaPaymentMethod,
  parsePgDateOnly,
  toPrismaExpenseSource,
  toPrismaPaymentMethod,
  toPrismaRecurrenceInterval,
} from '../lib/mappers.js';
import { prisma } from '../lib/prisma.js';
import { verifyPassword } from '../lib/security.js';

const jsonBackupSchema = z.object({
  formatVersion: z.string().min(1),
  settings: z.record(z.unknown()).nullable().optional(),
  categories: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string().trim().min(1).max(80),
      icon: z.string().trim().min(1).max(40).optional().default('tag'),
      colorToken: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#10b981'),
      isDefault: z.boolean().optional().default(false),
      isArchived: z.boolean().optional().default(false),
    })
  ),
  expenses: z.array(
    z.object({
      id: z.string().uuid(),
      expenseDate: z.string().refine(isValidDateString, 'Invalid YYYY-MM-DD expenseDate'),
      itemName: z.string().trim().min(1).max(160),
      amountMinor: z.number().int().positive().refine((n) => Number.isSafeInteger(n)),
      currency: z.string().trim().length(3).default('INR'),
      categoryId: z.string().uuid(),
      paymentMethod: z.enum(PAYMENT_METHODS),
      quantity: z.number().positive().nullable().optional(),
      unitPriceMinor: z.number().int().positive().nullable().optional(),
      merchant: z.string().max(160).nullable().optional(),
      notes: z.string().max(2000).nullable().optional(),
      tags: z.array(z.string().trim().min(1).max(40)).optional().default([]),
      source: z.enum(EXPENSE_SOURCES).optional().default('import'),
      createdAt: z.string().optional(),
      updatedAt: z.string().optional(),
    })
  ),
  budgets: z
    .array(
      z.object({
        id: z.string().uuid(),
        month: z.string().refine(isValidMonthString),
        categoryId: z.string().uuid().nullable(),
        limitMinor: z.number().int().positive().refine((n) => Number.isSafeInteger(n)),
        currency: z.string().trim().length(3).default('INR'),
      })
    )
    .optional()
    .default([]),
  recurringTemplates: z
    .array(
      z.object({
        id: z.string().uuid(),
        title: z.string().trim().min(1).max(160),
        suggestedAmountMinor: z.number().int().positive().refine((n) => Number.isSafeInteger(n)),
        currency: z.string().trim().length(3).default('INR'),
        categoryId: z.string().uuid(),
        paymentMethod: z.enum(PAYMENT_METHODS),
        interval: z.enum(RECURRENCE_INTERVALS),
        nextDueDate: z.string().refine(isValidDateString),
        merchant: z.string().max(160).nullable().optional(),
        notes: z.string().max(2000).nullable().optional(),
        isActive: z.boolean().optional().default(true),
      })
    )
    .optional()
    .default([]),
});

interface ParsedXlsxRow {
  rowNumber: number;
  id?: string;
  expenseDate?: string;
  itemName?: string;
  categoryName?: string;
  quantity?: number | null;
  unitPriceMinor?: number | null;
  amountMinor?: number;
  currency: string;
  paymentMethod?: PaymentMethod;
  merchant?: string | null;
  notes?: string | null;
  source: ExpenseSource;
  error?: string;
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return formatPgDateOnly(val);
  if (typeof val === 'object' && 'text' in val && typeof val.text === 'string') return val.text;
  if (typeof val === 'object' && 'result' in val && val.result !== undefined) {
    return String(val.result);
  }
  return String(val);
}

function cellToDateString(val: ExcelJS.CellValue): string | null {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return formatPgDateOnly(val);
  }
  const s = cellToString(val).trim().slice(0, 10);
  return isValidDateString(s) ? s : null;
}

async function parseXlsxTransactions(buffer: Buffer): Promise<{
  rows: ParsedXlsxRow[];
  formatVersion: string;
}> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);

  const txSheet = wb.getWorksheet('Transactions');
  if (!txSheet) {
    throw validationError('Workbook is missing the required "Transactions" worksheet.');
  }

  let formatVersion = '1.0';
  const metaSheet = wb.getWorksheet('App Metadata');
  if (metaSheet) {
    metaSheet.eachRow((row, idx) => {
      if (idx > 1 && cellToString(row.getCell(1).value).trim() === 'Workbook Schema Version') {
        const v = cellToString(row.getCell(2).value).trim();
        if (v) formatVersion = v;
      }
    });
  }

  const headerRow = txSheet.getRow(1);
  const firstHeader = cellToString(headerRow.getCell(1).value).trim();
  const thirdHeader = cellToString(headerRow.getCell(3).value).trim();
  if (firstHeader !== 'Expense ID' || !thirdHeader.includes('Item')) {
    throw validationError('Transactions worksheet headers do not match ExpenseTracker.xlsx format.');
  }

  const rows: ParsedXlsxRow[] = [];
  txSheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    const rawId = cellToString(row.getCell(1).value).trim();
    const expenseDate = cellToDateString(row.getCell(2).value);
    const itemName = cellToString(row.getCell(3).value).trim();
    const categoryName = cellToString(row.getCell(4).value).trim();
    const rawQty = cellToString(row.getCell(5).value).trim();
    const rawUnit = cellToString(row.getCell(6).value).trim();
    const rawTotal = cellToString(row.getCell(7).value).trim();
    const currency = (cellToString(row.getCell(8).value).trim() || 'INR').toUpperCase();
    const paymentRaw = cellToString(row.getCell(9).value).trim();
    const merchant = cellToString(row.getCell(10).value).trim() || null;
    const notes = cellToString(row.getCell(11).value).trim() || null;
    const sourceRaw = cellToString(row.getCell(14).value).trim();

    if (!rawId && !itemName && !rawTotal) {
      return;
    }

    const errors: string[] = [];
    const idParsed = z.string().uuid().safeParse(rawId);
    if (!idParsed.success) errors.push('Invalid Expense ID UUID');
    if (!expenseDate) errors.push('Invalid Expense Date');
    if (!itemName || itemName.length > 160) errors.push('Item / Product required (max 160)');
    if (!categoryName || categoryName.length > 80) errors.push('Category required');
    if (!/^[A-Z]{3}$/.test(currency)) errors.push('Invalid 3-letter currency');

    let amountMinor: number | undefined;
    try {
      amountMinor = parseMajorToMinor(rawTotal, currency);
    } catch {
      errors.push('Total Amount must be a positive number');
    }

    let quantity: number | null = null;
    if (rawQty) {
      const q = Number(rawQty);
      if (!Number.isFinite(q) || q <= 0) errors.push('Quantity must be > 0');
      else quantity = q;
    }

    let unitPriceMinor: number | null = null;
    if (rawUnit) {
      try {
        unitPriceMinor = parseMajorToMinor(rawUnit, currency);
      } catch {
        errors.push('Unit Price must be > 0');
      }
    }

    const pmParsed = z.enum(PAYMENT_METHODS).safeParse(paymentRaw);
    if (!pmParsed.success) errors.push('Invalid Payment Method');

    const srcParsed = z.enum(EXPENSE_SOURCES).safeParse(sourceRaw || 'import');

    rows.push({
      rowNumber,
      id: idParsed.success ? idParsed.data : undefined,
      expenseDate: expenseDate ?? undefined,
      itemName: itemName || undefined,
      categoryName: categoryName || undefined,
      quantity,
      unitPriceMinor,
      amountMinor,
      currency,
      paymentMethod: pmParsed.success ? pmParsed.data : undefined,
      merchant,
      notes,
      source: srcParsed.success ? srcParsed.data : 'import',
      error: errors.length > 0 ? errors.join('; ') : undefined,
    });
  });

  return { rows, formatVersion };
}

function detectFormat(filename: string, buffer: Buffer): 'json' | 'xlsx' {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.xlsx')) return 'xlsx';
  const trimmed = buffer.subarray(0, 32).toString('utf8').trimStart();
  if (trimmed.startsWith('{')) return 'json';
  return 'xlsx';
}

export async function previewImportFile(
  userId: string,
  file: { originalname: string; buffer: Buffer }
): Promise<ImportPreviewResponse> {
  const format = detectFormat(file.originalname, file.buffer);
  const existingExpenses = await prisma.expense.findMany({
    where: { userId },
    include: { category: { select: { name: true } } },
  });
  const existingById = new Map(existingExpenses.map((e) => [e.id, e]));

  if (format === 'json') {
    let rawJson: unknown;
    try {
      rawJson = JSON.parse(file.buffer.toString('utf8'));
    } catch {
      throw validationError('Selected JSON file is not valid JSON.');
    }

    const parsed = jsonBackupSchema.safeParse(rawJson);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0];
      throw validationError(
        `Invalid JSON backup format: ${firstErr?.path.join('.') ?? 'root'} — ${firstErr?.message ?? 'schema mismatch'}.`
      );
    }

    const data = parsed.data;
    if (data.formatVersion !== BACKUP_FORMAT_VERSION) {
      throw validationError(`Unsupported backup formatVersion "${data.formatVersion}".`);
    }

    const catIds = new Set(data.categories.map((c) => c.id));
    const items: ImportPreviewItem[] = [];
    const errors: Array<{ rowNumber: number; message: string }> = [];
    let newCount = 0;
    let duplicateCount = 0;
    let conflictingCount = 0;
    let invalidCount = 0;
    let minDate: string | null = null;
    let maxDate: string | null = null;

    data.expenses.forEach((exp, idx) => {
      const rowNumber = idx + 1;
      if (!minDate || exp.expenseDate < minDate) minDate = exp.expenseDate;
      if (!maxDate || exp.expenseDate > maxDate) maxDate = exp.expenseDate;

      if (!catIds.has(exp.categoryId)) {
        invalidCount++;
        const msg = 'Expense references a categoryId missing from the backup.';
        errors.push({ rowNumber, message: msg });
        items.push({
          rowNumber,
          id: exp.id,
          expenseDate: exp.expenseDate,
          itemName: exp.itemName,
          amountMinor: exp.amountMinor,
          status: 'invalid',
          reason: msg,
        });
        return;
      }

      const existing = existingById.get(exp.id);
      if (!existing) {
        newCount++;
        items.push({
          rowNumber,
          id: exp.id,
          expenseDate: exp.expenseDate,
          itemName: exp.itemName,
          amountMinor: exp.amountMinor,
          status: 'new',
        });
      } else {
        const same =
          existing.deletedAt === null &&
          formatPgDateOnly(existing.expenseDate) === exp.expenseDate &&
          existing.itemName === exp.itemName &&
          bigIntToSafeNumber(existing.amountMinor) === exp.amountMinor &&
          fromPrismaPaymentMethod(existing.paymentMethod) === exp.paymentMethod;
        if (same) {
          duplicateCount++;
          items.push({
            rowNumber,
            id: exp.id,
            expenseDate: exp.expenseDate,
            itemName: exp.itemName,
            amountMinor: exp.amountMinor,
            status: 'duplicate',
          });
        } else {
          conflictingCount++;
          items.push({
            rowNumber,
            id: exp.id,
            expenseDate: exp.expenseDate,
            itemName: exp.itemName,
            amountMinor: exp.amountMinor,
            status: 'conflicting',
            reason: 'Existing record differs or was soft-deleted.',
          });
        }
      }
    });

    return {
      format: 'json',
      formatVersion: data.formatVersion,
      dateRange: { from: minDate, to: maxDate },
      counts: {
        totalExpenses: data.expenses.length,
        newCount,
        duplicateCount,
        conflictingCount,
        invalidCount,
        categoriesCount: data.categories.length,
        budgetsCount: data.budgets.length,
        recurringCount: data.recurringTemplates.length,
      },
      items: items.slice(0, 200),
      errors,
    };
  }

  // XLSX preview
  const { rows, formatVersion } = await parseXlsxTransactions(file.buffer);
  const items: ImportPreviewItem[] = [];
  const errors: Array<{ rowNumber: number; message: string }> = [];
  let newCount = 0;
  let duplicateCount = 0;
  let conflictingCount = 0;
  let invalidCount = 0;
  let minDate: string | null = null;
  let maxDate: string | null = null;

  for (const r of rows) {
    if (r.expenseDate) {
      if (!minDate || r.expenseDate < minDate) minDate = r.expenseDate;
      if (!maxDate || r.expenseDate > maxDate) maxDate = r.expenseDate;
    }

    if (r.error || !r.id || !r.expenseDate || !r.itemName || !r.amountMinor || !r.paymentMethod) {
      invalidCount++;
      const msg = r.error ?? 'Invalid row values.';
      errors.push({ rowNumber: r.rowNumber, message: msg });
      items.push({
        rowNumber: r.rowNumber,
        id: r.id,
        expenseDate: r.expenseDate,
        itemName: r.itemName,
        amountMinor: r.amountMinor,
        categoryName: r.categoryName,
        status: 'invalid',
        reason: msg,
      });
      continue;
    }

    const existing = existingById.get(r.id);
    if (!existing) {
      newCount++;
      items.push({
        rowNumber: r.rowNumber,
        id: r.id,
        expenseDate: r.expenseDate,
        itemName: r.itemName,
        amountMinor: r.amountMinor,
        categoryName: r.categoryName,
        status: 'new',
      });
    } else {
      const same =
        existing.deletedAt === null &&
        formatPgDateOnly(existing.expenseDate) === r.expenseDate &&
        existing.itemName === r.itemName &&
        bigIntToSafeNumber(existing.amountMinor) === r.amountMinor &&
        fromPrismaPaymentMethod(existing.paymentMethod) === r.paymentMethod;
      if (same) {
        duplicateCount++;
        items.push({
          rowNumber: r.rowNumber,
          id: r.id,
          expenseDate: r.expenseDate,
          itemName: r.itemName,
          amountMinor: r.amountMinor,
          categoryName: r.categoryName,
          status: 'duplicate',
        });
      } else {
        conflictingCount++;
        items.push({
          rowNumber: r.rowNumber,
          id: r.id,
          expenseDate: r.expenseDate,
          itemName: r.itemName,
          amountMinor: r.amountMinor,
          categoryName: r.categoryName,
          status: 'conflicting',
          reason: 'Existing expense with same ID has different fields.',
        });
      }
    }
  }

  return {
    format: 'xlsx',
    formatVersion,
    dateRange: { from: minDate, to: maxDate },
    counts: {
      totalExpenses: rows.length,
      newCount,
      duplicateCount,
      conflictingCount,
      invalidCount,
      categoriesCount: 0,
      budgetsCount: 0,
      recurringCount: 0,
    },
    items: items.slice(0, 200),
    errors,
  };
}

export async function commitImportFile(
  userId: string,
  file: { originalname: string; buffer: Buffer },
  options: {
    mode: 'merge' | 'replace';
    conflictPolicy: 'skip' | 'overwrite';
    password?: string;
    requestId?: string;
  }
): Promise<ImportCommitResponse> {
  const format = detectFormat(file.originalname, file.buffer);

  if (options.mode === 'replace') {
    if (format !== 'json') {
      throw validationError('Replace mode is only supported for full JSON backups.');
    }
    if (!options.password) {
      throw validationError('Password re-authentication is required to replace current data.', {
        password: 'Enter your password to confirm replace.',
      });
    }
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await verifyPassword(user.passwordHash, options.password))) {
      throw unauthenticatedError('Password verification failed.');
    }
  }

  if (format === 'json') {
    let rawJson: unknown;
    try {
      rawJson = JSON.parse(file.buffer.toString('utf8'));
    } catch {
      throw validationError('Invalid JSON file.');
    }
    const parsed = jsonBackupSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw validationError('JSON backup validation failed.');
    }
    const data = parsed.data;
    const catIdSet = new Set(data.categories.map((c) => c.id));
    for (const exp of data.expenses) {
      if (!catIdSet.has(exp.categoryId)) {
        throw validationError(`Expense "${exp.itemName}" references missing categoryId.`);
      }
    }

    return prisma.$transaction(async (tx) => {
      let inserted = 0;
      let updated = 0;
      let skipped = 0;
      let categoriesCreated = 0;

      if (options.mode === 'replace') {
        await tx.expense.deleteMany({ where: { userId } });
        await tx.budget.deleteMany({ where: { userId } });
        await tx.recurringExpenseTemplate.deleteMany({ where: { userId } });
        await tx.userSettings.updateMany({ where: { userId }, data: { defaultCategoryId: null } });
        await tx.category.deleteMany({ where: { userId } });
      }

      const existingCats = await tx.category.findMany({ where: { userId } });
      const catByNorm = new Map(existingCats.map((c) => [c.normalizedName, c]));
      const catById = new Map(existingCats.map((c) => [c.id, c]));
      const backupCatIdToDbId = new Map<string, string>();

      for (const cat of data.categories) {
        const norm = cat.name.trim().toLowerCase();
        const found = catById.get(cat.id) ?? catByNorm.get(norm);
        if (found) {
          backupCatIdToDbId.set(cat.id, found.id);
        } else {
          const created = await tx.category.create({
            data: {
              id: cat.id,
              userId,
              name: cat.name.trim(),
              normalizedName: norm,
              icon: cat.icon,
              colorToken: cat.colorToken,
              isDefault: cat.isDefault,
              isArchived: cat.isArchived,
            },
          });
          categoriesCreated++;
          backupCatIdToDbId.set(cat.id, created.id);
          catById.set(created.id, created);
          catByNorm.set(created.normalizedName, created);
        }
      }

      for (const exp of data.expenses) {
        const mappedCatId = backupCatIdToDbId.get(exp.categoryId)!;
        const existing = await tx.expense.findFirst({ where: { id: exp.id, userId } });

        if (!existing) {
          await tx.expense.create({
            data: {
              id: exp.id,
              userId,
              expenseDate: parsePgDateOnly(exp.expenseDate),
              itemName: exp.itemName.trim(),
              amountMinor: BigInt(exp.amountMinor),
              currency: exp.currency,
              categoryId: mappedCatId,
              paymentMethod: toPrismaPaymentMethod(exp.paymentMethod),
              quantity:
                exp.quantity !== undefined && exp.quantity !== null
                  ? new Prisma.Decimal(exp.quantity)
                  : null,
              unitPriceMinor:
                exp.unitPriceMinor !== undefined && exp.unitPriceMinor !== null
                  ? BigInt(exp.unitPriceMinor)
                  : null,
              merchant: exp.merchant?.trim() || null,
              notes: exp.notes?.trim() || null,
              tags: exp.tags ?? [],
              source: toPrismaExpenseSource(exp.source ?? 'import'),
              deletedAt: null,
            },
          });
          inserted++;
        } else if (options.conflictPolicy === 'overwrite') {
          await tx.expense.update({
            where: { id: existing.id },
            data: {
              expenseDate: parsePgDateOnly(exp.expenseDate),
              itemName: exp.itemName.trim(),
              amountMinor: BigInt(exp.amountMinor),
              currency: exp.currency,
              categoryId: mappedCatId,
              paymentMethod: toPrismaPaymentMethod(exp.paymentMethod),
              quantity:
                exp.quantity !== undefined && exp.quantity !== null
                  ? new Prisma.Decimal(exp.quantity)
                  : null,
              unitPriceMinor:
                exp.unitPriceMinor !== undefined && exp.unitPriceMinor !== null
                  ? BigInt(exp.unitPriceMinor)
                  : null,
              merchant: exp.merchant?.trim() || null,
              notes: exp.notes?.trim() || null,
              tags: exp.tags ?? [],
              deletedAt: null,
            },
          });
          updated++;
        } else {
          skipped++;
        }
      }

      let budgetsImported = 0;
      for (const b of data.budgets) {
        const mappedCatId = b.categoryId ? backupCatIdToDbId.get(b.categoryId) ?? null : null;
        const existing = await tx.budget.findFirst({
          where: { userId, month: b.month, categoryId: mappedCatId },
        });
        if (!existing) {
          await tx.budget.create({
            data: {
              id: b.id,
              userId,
              month: b.month,
              categoryId: mappedCatId,
              limitMinor: BigInt(b.limitMinor),
              currency: b.currency,
            },
          });
          budgetsImported++;
        } else if (options.mode === 'replace' || options.conflictPolicy === 'overwrite') {
          await tx.budget.update({
            where: { id: existing.id },
            data: { limitMinor: BigInt(b.limitMinor), currency: b.currency },
          });
          budgetsImported++;
        }
      }

      let recurringImported = 0;
      for (const r of data.recurringTemplates) {
        const mappedCatId = backupCatIdToDbId.get(r.categoryId);
        if (!mappedCatId) continue;
        const existing = await tx.recurringExpenseTemplate.findFirst({
          where: { id: r.id, userId },
        });
        if (!existing) {
          await tx.recurringExpenseTemplate.create({
            data: {
              id: r.id,
              userId,
              title: r.title,
              suggestedAmountMinor: BigInt(r.suggestedAmountMinor),
              currency: r.currency,
              categoryId: mappedCatId,
              paymentMethod: toPrismaPaymentMethod(r.paymentMethod),
              interval: toPrismaRecurrenceInterval(r.interval as RecurrenceInterval),
              nextDueDate: parsePgDateOnly(r.nextDueDate),
              merchant: r.merchant ?? null,
              notes: r.notes ?? null,
              isActive: r.isActive,
            },
          });
          recurringImported++;
        }
      }

      await tx.auditEvent.create({
        data: {
          userId,
          eventType: 'IMPORT_COMMIT',
          metadata: {
            format: 'json',
            mode: options.mode,
            inserted,
            updated,
            skipped,
          },
          requestId: options.requestId,
        },
      });

      return {
        mode: options.mode,
        inserted,
        updated,
        skipped,
        categoriesCreated,
        budgetsImported,
        recurringImported,
      };
    });
  }

  // XLSX commit (merge only)
  const { rows } = await parseXlsxTransactions(file.buffer);
  const invalidRows = rows.filter(
    (r) => r.error || !r.id || !r.expenseDate || !r.itemName || !r.amountMinor || !r.paymentMethod || !r.categoryName
  );
  if (invalidRows.length > 0) {
    throw validationError(
      `Cannot commit workbook: row ${invalidRows[0]!.rowNumber} is invalid (${invalidRows[0]!.error}).`
    );
  }

  return prisma.$transaction(async (tx) => {
    const existingCats = await tx.category.findMany({ where: { userId } });
    const catByNorm = new Map(existingCats.map((c) => [c.normalizedName, c]));
    let categoriesCreated = 0;
    let inserted = 0;
    let updated = 0;
    let skipped = 0;

    for (const r of rows) {
      const normCat = r.categoryName!.trim().toLowerCase();
      let cat = catByNorm.get(normCat);
      if (!cat) {
        cat = await tx.category.create({
          data: {
            userId,
            name: r.categoryName!.trim(),
            normalizedName: normCat,
            icon: 'tag',
            colorToken: '#10b981',
            isDefault: false,
            isArchived: false,
          },
        });
        catByNorm.set(normCat, cat);
        categoriesCreated++;
      }

      const existing = await tx.expense.findFirst({ where: { id: r.id!, userId } });
      if (!existing) {
        await tx.expense.create({
          data: {
            id: r.id!,
            userId,
            expenseDate: parsePgDateOnly(r.expenseDate!),
            itemName: r.itemName!,
            amountMinor: BigInt(r.amountMinor!),
            currency: r.currency,
            categoryId: cat.id,
            paymentMethod: toPrismaPaymentMethod(r.paymentMethod!),
            quantity: r.quantity !== undefined && r.quantity !== null ? new Prisma.Decimal(r.quantity) : null,
            unitPriceMinor: r.unitPriceMinor !== undefined && r.unitPriceMinor !== null ? BigInt(r.unitPriceMinor) : null,
            merchant: r.merchant ?? null,
            notes: r.notes ?? null,
            tags: [],
            source: toPrismaExpenseSource(r.source),
          },
        });
        inserted++;
      } else if (options.conflictPolicy === 'overwrite') {
        await tx.expense.update({
          where: { id: existing.id },
          data: {
            expenseDate: parsePgDateOnly(r.expenseDate!),
            itemName: r.itemName!,
            amountMinor: BigInt(r.amountMinor!),
            currency: r.currency,
            categoryId: cat.id,
            paymentMethod: toPrismaPaymentMethod(r.paymentMethod!),
            quantity: r.quantity !== undefined && r.quantity !== null ? new Prisma.Decimal(r.quantity) : null,
            unitPriceMinor: r.unitPriceMinor !== undefined && r.unitPriceMinor !== null ? BigInt(r.unitPriceMinor) : null,
            merchant: r.merchant ?? null,
            notes: r.notes ?? null,
            deletedAt: null,
          },
        });
        updated++;
      } else {
        skipped++;
      }
    }

    await tx.auditEvent.create({
      data: {
        userId,
        eventType: 'IMPORT_COMMIT',
        metadata: {
          format: 'xlsx',
          mode: 'merge',
          inserted,
          updated,
          skipped,
        },
        requestId: options.requestId,
      },
    });

    return {
      mode: 'merge',
      inserted,
      updated,
      skipped,
      categoriesCreated,
      budgetsImported: 0,
      recurringImported: 0,
    };
  });
}
