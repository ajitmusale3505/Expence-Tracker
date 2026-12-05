import { Router } from 'express';
import { getCurrentMonthInTimeZone, upsertBudgetSchema, uuidSchema } from '@tracker/shared';
import { validationError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { requireCsrfToken } from '../middleware/csrf.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateBody } from '../middleware/validate.js';
import { deleteBudget, listBudgetsForMonth, upsertBudget } from '../services/budget.service.js';

export const budgetsRouter = Router();

budgetsRouter.use(requireAuth);

budgetsRouter.get('/', async (req, res, next) => {
  try {
    let month = typeof req.query.month === 'string' ? req.query.month : '';
    if (!month) {
      const settings = await prisma.userSettings.findUnique({
        where: { userId: req.auth!.userId },
        select: { timezone: true },
      });
      month = getCurrentMonthInTimeZone(settings?.timezone ?? 'Asia/Kolkata');
    }
    const items = await listBudgetsForMonth(req.auth!.userId, month);
    res.json({ month, items });
  } catch (err) {
    next(err);
  }
});

budgetsRouter.put('/', requireCsrfToken, validateBody(upsertBudgetSchema), async (req, res, next) => {
  try {
    const item = await upsertBudget(req.auth!.userId, req.body);
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

budgetsRouter.delete('/:id', requireCsrfToken, async (req, res, next) => {
  try {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) throw validationError('Invalid budget ID.');
    const result = await deleteBudget(req.auth!.userId, idParsed.data);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
