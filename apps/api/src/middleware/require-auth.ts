import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { unauthenticatedError } from '../lib/errors.js';
import { hashSessionToken } from '../lib/security.js';

export const SESSION_COOKIE_NAME = 'tracker_session';

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken !== 'string' || rawToken.length < 32) {
      next(unauthenticatedError());
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: { id: true, email: true, isActive: true },
        },
      },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt.getTime() <= Date.now() ||
      !session.user.isActive
    ) {
      next(unauthenticatedError('Your session has expired. Please sign in again.'));
      return;
    }

    req.auth = {
      userId: session.userId,
      sessionId: session.id,
      csrfSecret: session.csrfSecret,
      email: session.user.email,
    };

    next();
  } catch (err) {
    next(err);
  }
}
