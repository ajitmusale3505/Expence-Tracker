import type { NextFunction, Request, Response } from 'express';
import { getEnv } from '../config/env.js';
import { forbiddenError } from '../lib/errors.js';
import { timingSafeEqualStrings } from '../lib/security.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function verifyTrustedOrigin(req: Request, _res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method)) {
    next();
    return;
  }

  const env = getEnv();
  const allowedOrigin = new URL(env.WEB_ORIGIN).origin;
  const origin = req.header('origin');
  const referer = req.header('referer');

  if (origin) {
    if (origin !== allowedOrigin) {
      next(forbiddenError('CSRF_INVALID', 'Request origin is not allowed.'));
      return;
    }
  } else if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (refOrigin !== allowedOrigin) {
        next(forbiddenError('CSRF_INVALID', 'Request referer origin is not allowed.'));
        return;
      }
    } catch {
      next(forbiddenError('CSRF_INVALID', 'Invalid referer header.'));
      return;
    }
  }

  next();
}

export function requireCsrfToken(req: Request, _res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method)) {
    next();
    return;
  }

  const headerToken = req.header('x-csrf-token');
  if (!req.auth || typeof headerToken !== 'string' || !timingSafeEqualStrings(headerToken, req.auth.csrfSecret)) {
    next(forbiddenError('CSRF_INVALID', 'Invalid or missing CSRF token. Refresh the page and retry.'));
    return;
  }

  next();
}
