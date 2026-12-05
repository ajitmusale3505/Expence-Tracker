import ExcelJS from 'exceljs';
import { getTodayInTimeZone } from '@tracker/shared';
import type { Response } from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../lib/prisma.js';
import { isTestDatabaseReachable, resetDatabase, setupAuthenticatedAgent } from './helpers/db.js';

function binaryParser(res: Response, callback: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  const stream = res as unknown as NodeJS.ReadableStream;
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  stream.on('end', () => callback(null, Buffer.concat(chunks)));
  stream.on('error', (err) => callback(err, Buffer.alloc(0)));
}

describe('Excel Export & Backup/Restore API integration (Milestone 4)', async () => {
  const dbReady = await isTestDatabaseReachable();
  const app = createApp({ authRateLimitMax: 100 });

  beforeAll(() => {
    if (!dbReady) {
      throw new Error('PostgreSQL 17 test database is not reachable.');
    }
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it('generates 6-sheet ExpenseTracker.xlsx matching analytics totals and excludes soft-deleted rows', async () => {
    const { agent, csrfToken, categories } = await setupAuthenticatedAgent(app);
    const today = getTodayInTimeZone('Asia/Kolkata');
    const month = today.slice(0, 7);
    const food = categories.find((c) => c.name === 'Food & Dining') ?? categories[0]!;

    await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: today,
        itemName: 'Masala Dosa',
        amountMinor: 18550,
        categoryId: food.id,
        paymentMethod: 'UPI',
        merchant: 'Vidyarthi Bhavan',
      });

    const delItem = await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: today,
        itemName: 'Deleted Snack',
        amountMinor: 9900,
        categoryId: food.id,
        paymentMethod: 'Cash',
      });
    await agent.delete(`/api/expenses/${delItem.body.item.id}`).set('X-CSRF-Token', csrfToken);

    await agent
      .put('/api/budgets')
      .set('X-CSRF-Token', csrfToken)
      .send({ month, categoryId: null, limitMinor: 500000 });

    const xlsxRes = await agent
      .get('/api/exports/expenses.xlsx')
      .buffer(true)
      .parse(binaryParser);

    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers['content-disposition']).toContain('ExpenseTracker.xlsx');

    const wb = new ExcelJS.Workbook();
    const xlsxBuf = new Uint8Array(xlsxRes.body as Buffer).buffer;
    await wb.xlsx.load(xlsxBuf);

    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Transactions',
      'Monthly Summary',
      'Category Summary',
      'Payment Methods',
      'Budgets',
      'App Metadata',
    ]);

    const txSheet = wb.getWorksheet('Transactions')!;
    expect(txSheet.rowCount).toBe(2); // header + 1 active expense
    const dataRow = txSheet.getRow(2);
    expect(dataRow.getCell(3).value).toBe('Masala Dosa');
    expect(dataRow.getCell(7).value).toBe(185.5);
    expect(dataRow.getCell(9).value).toBe('UPI');

    const summaryRes = await agent.get('/api/analytics/summary?preset=this_month');
    expect(summaryRes.body.kpis.monthTotalMinor).toBe(18550);

    const monthlySheet = wb.getWorksheet('Monthly Summary')!;
    expect(monthlySheet.getRow(2).getCell(2).value).toBe(185.5);
  });

  it('supports JSON backup round-trip, preview duplicate/conflict detection, and atomic rollback on invalid commit', async () => {
    const { agent, csrfToken, categories, userId } = await setupAuthenticatedAgent(app);
    const today = getTodayInTimeZone('Asia/Kolkata');
    const food = categories[0]!;

    const expRes = await agent
      .post('/api/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        expenseDate: today,
        itemName: 'Backup Target Item',
        amountMinor: 42000,
        categoryId: food.id,
        paymentMethod: 'UPI',
      });
    const expId = expRes.body.item.id as string;

    const backupRes = await agent.get('/api/exports/backup.json');
    expect(backupRes.status).toBe(200);
    const rawBackup = backupRes.text;
    const parsedBackup = JSON.parse(rawBackup);
    expect(rawBackup).not.toContain('passwordHash');
    expect(rawBackup).not.toContain('csrfSecret');
    expect(parsedBackup.expenses).toHaveLength(1);

    // Preview unchanged backup => duplicateCount: 1
    const dupPreview = await agent
      .post('/api/imports/preview')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from(rawBackup, 'utf-8'), 'backup.json');
    expect(dupPreview.status).toBe(200);
    expect(dupPreview.body.counts.duplicateCount).toBe(1);
    expect(dupPreview.body.counts.newCount).toBe(0);

    // Modify local DB item so backup becomes conflicting
    await agent
      .patch(`/api/expenses/${expId}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ amountMinor: 99000 });

    const conflictPreview = await agent
      .post('/api/imports/preview')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', Buffer.from(rawBackup, 'utf-8'), 'backup.json');
    expect(conflictPreview.status).toBe(200);
    expect(conflictPreview.body.counts.conflictingCount).toBe(1);

    // Replace with wrong password must fail and leave existing data untouched
    const badReplace = await agent
      .post('/api/imports/commit')
      .set('X-CSRF-Token', csrfToken)
      .field('mode', 'replace')
      .field('conflictPolicy', 'overwrite')
      .field('password', 'WrongPassword!')
      .attach('file', Buffer.from(rawBackup, 'utf-8'), 'backup.json');
    expect(badReplace.status).toBe(401);
    const stillModified = await agent.get(`/api/expenses/${expId}`);
    expect(stillModified.body.item.amountMinor).toBe(99000);

    // Clear data then restore via replace with valid password
    const clearRes = await agent
      .post('/api/settings/clear-data')
      .set('X-CSRF-Token', csrfToken)
      .send({ password: 'StrongPassword123!', confirmation: 'DELETE' });
    expect(clearRes.status).toBe(200);
    expect(await prisma.expense.count({ where: { userId } })).toBe(0);

    const restoreCommit = await agent
      .post('/api/imports/commit')
      .set('X-CSRF-Token', csrfToken)
      .field('mode', 'replace')
      .field('conflictPolicy', 'overwrite')
      .field('password', 'StrongPassword123!')
      .attach('file', Buffer.from(rawBackup, 'utf-8'), 'backup.json');
    expect(restoreCommit.status).toBe(200);
    expect(restoreCommit.body.inserted).toBe(1);

    const restoredItem = await agent.get(`/api/expenses/${expId}`);
    expect(restoredItem.status).toBe(200);
    expect(restoredItem.body.item.amountMinor).toBe(42000);
  });

  it('rejects malformed XLSX rows in preview and refuses commit without mutating DB', async () => {
    const { agent, csrfToken, userId } = await setupAuthenticatedAgent(app);

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('Transactions');
    sheet.addRow(['Expense ID', 'Expense Date', 'Item / Product', 'Category', 'Total Amount', 'Payment Method']);
    sheet.addRow(['not-a-uuid', '2026-11-28', 'Bad Row', 'Food & Dining', -50, 'UPI']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    const previewRes = await agent
      .post('/api/imports/preview')
      .set('X-CSRF-Token', csrfToken)
      .attach('file', buf, 'bad.xlsx');
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.counts.invalidCount).toBe(1);

    const commitRes = await agent
      .post('/api/imports/commit')
      .set('X-CSRF-Token', csrfToken)
      .field('mode', 'merge')
      .field('conflictPolicy', 'skip')
      .attach('file', buf, 'bad.xlsx');
    expect(commitRes.status).toBe(400);
    expect(await prisma.expense.count({ where: { userId } })).toBe(0);
  });
});
