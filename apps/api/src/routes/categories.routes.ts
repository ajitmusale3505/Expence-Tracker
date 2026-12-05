import { Router } from 'express';
import { createCategorySchema, updateCategorySchema, uuidSchema } from '@tracker/shared';
import { validationError } from '../lib/errors.js';
import { requireCsrfToken } from '../middleware/csrf.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateBody } from '../middleware/validate.js';
import { createCategory, listCategories, updateCategory } from '../services/category.service.js';

export const categoriesRouter = Router();

categoriesRouter.use(requireAuth);

categoriesRouter.get('/', async (req, res, next) => {
  try {
    const includeArchived = req.query.includeArchived === 'true';
    const items = await listCategories(req.auth!.userId, includeArchived);
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

categoriesRouter.post('/', requireCsrfToken, validateBody(createCategorySchema), async (req, res, next) => {
  try {
    const item = await createCategory(req.auth!.userId, req.body);
    res.status(201).json({ item });
  } catch (err) {
    next(err);
  }
});

categoriesRouter.patch('/:id', requireCsrfToken, validateBody(updateCategorySchema), async (req, res, next) => {
  try {
    const idParsed = uuidSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      throw validationError('Invalid category ID.');
    }
    const item = await updateCategory(req.auth!.userId, idParsed.data, req.body);
    res.json({ item });
  } catch (err) {
    next(err);
  }
});
