import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { validationError } from '../lib/errors.js';
import { requireCsrfToken } from '../middleware/csrf.js';
import { createAuthRateLimiter } from '../middleware/rate-limit.js';
import { requireAuth } from '../middleware/require-auth.js';
import { commitImportFile, previewImportFile } from '../services/import.service.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 1,
  },
});

const commitBodySchema = z.object({
  mode: z.enum(['merge', 'replace']).default('merge'),
  conflictPolicy: z.enum(['skip', 'overwrite']).default('skip'),
  password: z.string().optional(),
});

export const importsRouter = Router();

importsRouter.use(requireAuth);

importsRouter.post('/preview', requireCsrfToken, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      throw validationError('Select a JSON backup or ExpenseTracker.xlsx file to preview.');
    }
    const preview = await previewImportFile(req.auth!.userId, req.file);
    res.json(preview);
  } catch (err) {
    next(err);
  }
});

const importCommitLimiter = createAuthRateLimiter(10);

importsRouter.post(
  '/commit',
  importCommitLimiter,
  requireCsrfToken,
  upload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        throw validationError('Select a JSON backup or ExpenseTracker.xlsx file to import.');
      }
      const parsed = commitBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw validationError('Invalid import commit options.');
      }
      const result = await commitImportFile(req.auth!.userId, req.file, {
        ...parsed.data,
        requestId: req.requestId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);
