import { Router, type Response } from 'express';
import { changePasswordSchema, loginSchema, setupAccountSchema } from '@tracker/shared';
import { getEnv } from '../config/env.js';
import { requireCsrfToken } from '../middleware/csrf.js';
import { createAuthRateLimiter } from '../middleware/rate-limit.js';
import { requireAuth, SESSION_COOKIE_NAME } from '../middleware/require-auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  changeOwnerPassword,
  getAuthenticatedMe,
  getSetupStatus,
  loginOwner,
  logoutSession,
  setupInitialOwner,
} from '../services/auth.service.js';

function setSessionCookie(res: Response, rawToken: string, expiresAt: Date): void {
  const env = getEnv();
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
}

function clearSessionCookie(res: Response): void {
  const env = getEnv();
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
  });
}

export function createAuthRouter(rateLimitMax = 15): Router {
  const router = Router();
  const authLimiter = createAuthRateLimiter(rateLimitMax);

  router.get('/setup-status', async (_req, res, next) => {
    try {
      const status = await getSetupStatus();
      res.json(status);
    } catch (err) {
      next(err);
    }
  });

  router.post('/setup', authLimiter, validateBody(setupAccountSchema), async (req, res, next) => {
    try {
      const result = await setupInitialOwner(req.body, {
        userAgent: req.header('user-agent'),
        ip: req.ip,
        requestId: req.requestId,
      });
      setSessionCookie(res, result.session.rawToken, result.session.expiresAt);
      res.status(201).json({
        user: result.user,
        settings: result.settings,
        csrfToken: result.session.csrfSecret,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', authLimiter, validateBody(loginSchema), async (req, res, next) => {
    try {
      const result = await loginOwner(req.body, {
        userAgent: req.header('user-agent'),
        ip: req.ip,
        requestId: req.requestId,
      });
      setSessionCookie(res, result.session.rawToken, result.session.expiresAt);
      res.json({
        user: result.user,
        settings: result.settings,
        csrfToken: result.session.csrfSecret,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', requireAuth, requireCsrfToken, async (req, res, next) => {
    try {
      await logoutSession(req.auth!.sessionId, req.auth!.userId, req.requestId);
      clearSessionCookie(res);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const me = await getAuthenticatedMe(req.auth!.userId, req.auth!.csrfSecret);
      res.json(me);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/change-password',
    authLimiter,
    requireAuth,
    requireCsrfToken,
    validateBody(changePasswordSchema),
    async (req, res, next) => {
      try {
        const session = await changeOwnerPassword(req.auth!.userId, req.body, {
          userAgent: req.header('user-agent'),
          ip: req.ip,
          requestId: req.requestId,
        });
        setSessionCookie(res, session.rawToken, session.expiresAt);
        res.json({ ok: true, csrfToken: session.csrfSecret });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
