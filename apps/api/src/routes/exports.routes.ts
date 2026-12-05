import { Router } from 'express';
import { WORKBOOK_FILENAME, getTodayInTimeZone } from '@tracker/shared';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/require-auth.js';
import { generateJsonBackupSnapshot } from '../services/backup-json.service.js';
import { generateExpensesWorkbookBuffer } from '../services/export-xlsx.service.js';

export const exportsRouter = Router();

exportsRouter.use(requireAuth);

exportsRouter.get('/expenses.xlsx', async (req, res, next) => {
  try {
    const { buffer, transactionCount } = await generateExpensesWorkbookBuffer(
      req.auth!.userId,
      req.requestId
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${WORKBOOK_FILENAME}"`);
    res.setHeader('X-Transaction-Count', String(transactionCount));
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

exportsRouter.get('/backup.json', async (req, res, next) => {
  try {
    const [snapshot, settings] = await Promise.all([
      generateJsonBackupSnapshot(req.auth!.userId, req.requestId),
      prisma.userSettings.findUnique({
        where: { userId: req.auth!.userId },
        select: { timezone: true },
      }),
    ]);
    const today = getTodayInTimeZone(settings?.timezone ?? 'Asia/Kolkata');
    const filename = `ExpenseTracker-backup-${today}.json`;

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(snapshot, null, 2));
  } catch (err) {
    next(err);
  }
});
