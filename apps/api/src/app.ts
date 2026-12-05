import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env.js';
import { verifyTrustedOrigin } from './middleware/csrf.js';
import { errorHandler } from './middleware/error-handler.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { analyticsRouter } from './routes/analytics.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { budgetsRouter } from './routes/budgets.routes.js';
import { categoriesRouter } from './routes/categories.routes.js';
import { expensesRouter } from './routes/expenses.routes.js';
import { exportsRouter } from './routes/exports.routes.js';
import { healthRouter } from './routes/health.routes.js';
import { importsRouter } from './routes/imports.routes.js';
import { recurringRouter } from './routes/recurring.routes.js';
import { settingsRouter } from './routes/settings.routes.js';

export interface CreateAppOptions {
  authRateLimitMax?: number;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const env = getEnv();
  const app = express();

  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  app.use(requestIdMiddleware);
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use(verifyTrustedOrigin);

  app.use('/api/health', healthRouter);
  app.use('/api/auth', createAuthRouter(options.authRateLimitMax));
  app.use('/api/expenses', expensesRouter);
  app.use('/api/categories', categoriesRouter);
  app.use('/api/budgets', budgetsRouter);
  app.use('/api/recurring', recurringRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/exports', exportsRouter);
  app.use('/api/imports', importsRouter);
  app.use('/api/settings', settingsRouter);

  app.use('/api', (req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found.',
        requestId: req.requestId,
      },
    });
  });

  app.use(errorHandler);
  return app;
}
