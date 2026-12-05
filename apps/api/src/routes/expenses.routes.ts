import { Router } from 'express';
import {
  createExpenseSchema,
  expenseListQuerySchema,
  updateExpenseSchema,
  uuidSchema,
} from '@tracker/shared';
import { validationError } from '../lib/errors.js';
import { requireCsrfToken } from '../middleware/csrf.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import {
  createExpense,
  getExpenseById,
  listExpenses,
  restoreExpense,
  softDeleteExpense,
  updateExpense,
} from '../services/expense.service.js';

export const expensesRouter = Router();

expensesRouter.use(requireAuth);

expensesRouter.get('/', validateQuery(expenseListQuerySchema), async (req, res, next) => {
  try {
    const query = req.query as unknown as Omit<Parameters<typeof listExpenses>[0], 'userId'>;
    const result = await listExpenses({
      ...query,
      userId: req.auth!.userId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

expensesRouter.post('/', requireCsrfToken, validateBody(createExpenseSchema), async (req, res, next) => {
  try {
    const item = await createExpense(req.auth!.userId, req.body);
    res.status(201).json({ item });
  } catch (err) {
    next(err);
  }
});

expensesRouter.get('/:id', async (req, res, next) => {
  try {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) throw validationError('Invalid expense ID.');
    const item = await getExpenseById(req.auth!.userId, idParsed.data);
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

expensesRouter.patch('/:id', requireCsrfToken, validateBody(updateExpenseSchema), async (req, res, next) => {
  try {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) throw validationError('Invalid expense ID.');
    const item = await updateExpense(req.auth!.userId, idParsed.data, req.body);
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

expensesRouter.delete('/:id', requireCsrfToken, async (req, res, next) => {
  try {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) throw validationError('Invalid expense ID.');
    const result = await softDeleteExpense(req.auth!.userId, idParsed.data);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

expensesRouter.post('/:id/restore', requireCsrfToken, async (req, res, next) => {
  try {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) throw validationError('Invalid expense ID.');
    const item = await restoreExpense(req.auth!.userId, idParsed.data);
    res.json({ item });
  } catch (err) {
    next(err);
  }
});
