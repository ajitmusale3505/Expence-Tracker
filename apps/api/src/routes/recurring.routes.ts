import { Router } from 'express';
import { createRecurringSchema, updateRecurringSchema, uuidSchema } from '@tracker/shared';
import { validationError } from '../lib/errors.js';
import { requireCsrfToken } from '../middleware/csrf.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  createRecurringTemplate,
  deleteRecurringTemplate,
  listRecurringTemplates,
  updateRecurringTemplate,
} from '../services/recurring.service.js';

export const recurringRouter = Router();

recurringRouter.use(requireAuth);

recurringRouter.get('/', async (req, res, next) => {
  try {
    const items = await listRecurringTemplates(req.auth!.userId);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

recurringRouter.post('/', requireCsrfToken, validateBody(createRecurringSchema), async (req, res, next) => {
  try {
    const item = await createRecurringTemplate(req.auth!.userId, req.body);
    res.status(201).json({ item });
  } catch (err) {
    next(err);
  }
});

recurringRouter.patch('/:id', requireCsrfToken, validateBody(updateRecurringSchema), async (req, res, next) => {
  try {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) throw validationError('Invalid template ID.');
    const item = await updateRecurringTemplate(req.auth!.userId, idParsed.data, req.body);
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

recurringRouter.delete('/:id', requireCsrfToken, async (req, res, next) => {
  try {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) throw validationError('Invalid template ID.');
    const result = await deleteRecurringTemplate(req.auth!.userId, idParsed.data);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
