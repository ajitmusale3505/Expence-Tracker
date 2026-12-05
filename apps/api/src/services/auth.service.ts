import { DEFAULT_CATEGORIES } from '@tracker/shared';
import { getEnv } from '../config/env.js';
import { conflictError, unauthenticatedError, validationError } from '../lib/errors.js';
import { mapSettingsToDto, mapUserToDto } from '../lib/mappers.js';
import { prisma } from '../lib/prisma.js';
import {
  generateCsrfSecret,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../lib/security.js';

export async function getSetupStatus(): Promise<{ setupAvailable: boolean }> {
  const userCount = await prisma.user.count();
  return { setupAvailable: userCount === 0 };
}

async function createSessionForUser(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  userId: string,
  meta: { userAgent?: string; ip?: string }
) {
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const csrfSecret = generateCsrfSecret();
  const ttlDays = getEnv().SESSION_TTL_DAYS;
  const expiresAt = new Date(Date.now() + ttlDays * 86_400_000);

  await tx.session.create({
    data: {
      userId,
      tokenHash,
      csrfSecret,
      userAgent: meta.userAgent?.slice(0, 255),
      ipPrefix: meta.ip?.slice(0, 64),
      expiresAt,
    },
  });

  return { rawToken, csrfSecret, expiresAt };
}

export async function setupInitialOwner(
  input: { email: string; displayName: string; password: string },
  meta: { userAgent?: string; ip?: string; requestId?: string }
) {
  const passwordHash = await hashPassword(input.password);

  return prisma.$transaction(async (tx) => {
    const existingCount = await tx.user.count();
    if (existingCount > 0) {
      throw conflictError('Initial setup has already been completed. Please sign in.');
    }

    const user = await tx.user.create({
      data: {
        email: input.email.trim().toLowerCase(),
        displayName: input.displayName.trim(),
        passwordHash,
      },
    });

    for (const cat of DEFAULT_CATEGORIES) {
      await tx.category.create({
        data: {
          userId: user.id,
          name: cat.name,
          normalizedName: cat.name.trim().toLowerCase(),
          icon: cat.icon,
          colorToken: cat.colorToken,
          isDefault: true,
          isArchived: false,
        },
      });
    }

    const settings = await tx.userSettings.create({
      data: {
        userId: user.id,
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        weekStart: 'monday',
        dateFormat: 'DD/MM/YYYY',
        theme: 'system',
        defaultDashboardRange: 'this_month',
        budgetWarningPct: 75,
        budgetCriticalPct: 90,
      },
    });

    const session = await createSessionForUser(tx, user.id, meta);

    await tx.auditEvent.create({
      data: {
        userId: user.id,
        eventType: 'SETUP',
        metadata: { via: 'web-setup' },
        requestId: meta.requestId,
      },
    });

    return {
      user: mapUserToDto(user),
      settings: mapSettingsToDto(settings),
      session,
    };
  });
}

export async function loginOwner(
  input: { email: string; password: string },
  meta: { userAgent?: string; ip?: string; requestId?: string }
) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: { settings: true },
  });

  if (!user || !user.isActive) {
    throw unauthenticatedError('Invalid email or password.');
  }

  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    await prisma.auditEvent.create({
      data: {
        userId: user.id,
        eventType: 'LOGIN_FAILED',
        metadata: { reason: 'invalid_password' },
        requestId: meta.requestId,
      },
    });
    throw unauthenticatedError('Invalid email or password.');
  }

  const result = await prisma.$transaction(async (tx) => {
    const session = await createSessionForUser(tx, user.id, meta);
    const settings =
      user.settings ??
      (await tx.userSettings.create({
        data: { userId: user.id },
      }));

    await tx.auditEvent.create({
      data: {
        userId: user.id,
        eventType: 'LOGIN_SUCCESS',
        metadata: {},
        requestId: meta.requestId,
      },
    });

    return {
      user: mapUserToDto(user),
      settings: mapSettingsToDto(settings),
      session,
    };
  });

  return result;
}

export async function logoutSession(sessionId: string, userId: string, requestId?: string) {
  await prisma.$transaction(async (tx) => {
    await tx.session.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.auditEvent.create({
      data: {
        userId,
        eventType: 'LOGOUT',
        metadata: {},
        requestId,
      },
    });
  });
}

export async function getAuthenticatedMe(userId: string, csrfSecret: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { settings: true },
  });

  if (!user || !user.isActive) {
    throw unauthenticatedError();
  }

  const settings =
    user.settings ??
    (await prisma.userSettings.create({
      data: { userId: user.id },
    }));

  return {
    user: mapUserToDto(user),
    settings: mapSettingsToDto(settings),
    csrfToken: csrfSecret,
  };
}

export async function changeOwnerPassword(
  userId: string,
  input: { currentPassword: string; newPassword: string },
  meta: { userAgent?: string; ip?: string; requestId?: string }
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw unauthenticatedError();
  }

  const ok = await verifyPassword(user.passwordHash, input.currentPassword);
  if (!ok) {
    throw validationError('Current password is incorrect.', {
      currentPassword: 'Current password is incorrect.',
    });
  }

  const newHash = await hashPassword(input.newPassword);

  return prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });
    await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const session = await createSessionForUser(tx, userId, meta);
    await tx.auditEvent.create({
      data: {
        userId,
        eventType: 'PASSWORD_CHANGE',
        metadata: {},
        requestId: meta.requestId,
      },
    });
    return session;
  });
}
