import { Router } from 'express';
import { analyticsQuerySchema } from '@tracker/shared';
import { requireAuth } from '../middleware/require-auth.js';
import { validateQuery } from '../middleware/validate.js';
import { getAnalyticsSummary, getAnalyticsTrends } from '../services/analytics.service.js';

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth);

analyticsRouter.get('/summary', validateQuery(analyticsQuerySchema), async (req, res, next) => {
  try {
    const query = req.query as unknown as {
      preset: 'today' | '7d' | 'this_month' | 'last_month' | 'custom';
      from?: string;
      to?: string;
    };
    const data = await getAnalyticsSummary(req.auth!.userId, query);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

analyticsRouter.get('/trends', validateQuery(analyticsQuerySchema), async (req, res, next) => {
  try {
    const query = req.query as unknown as {
      preset: 'today' | '7d' | 'this_month' | 'last_month' | 'custom';
      from?: string;
      to?: string;
      months: number;
    };
    const data = await getAnalyticsTrends(req.auth!.userId, query);
    res.json(data);
  } catch (err) {
    next(err);
  }
});
