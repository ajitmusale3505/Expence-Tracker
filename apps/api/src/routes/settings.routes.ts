import { Router } from 'express';
import { clearDataSchema, updateSettingsSchema } from '@tracker/shared';
import { requireCsrfToken } from '../middleware/csrf.js';
import { createAuthRateLimiter } from '../middleware/rate-limit.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  clearUserApplicationData,
  getUserSettings,
  updateUserSettings,
} from '../services/settings.service.js';

export const settingsRouter = Router();

settingsRouter.use(requireAuth);

settingsRouter.get('/', async (req, res, next) => {
  try {
    const settings = await getUserSettings(req.auth!.userId);
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

settingsRouter.patch('/', requireCsrfToken, validateBody(updateSettingsSchema), async (req, res, next) => {
  try {
    const settings = await updateUserSettings(req.auth!.userId, req.body);
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

const destructiveLimiter = createAuthRateLimiter(5);

settingsRouter.post(
  '/clear-data',
  destructiveLimiter,
  requireCsrfToken,
  validateBody(clearDataSchema),
  async (req, res, next) => {
    try {
      const result = await clearUserApplicationData(
        req.auth!.userId,
        req.body.password,
        req.requestId
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);
