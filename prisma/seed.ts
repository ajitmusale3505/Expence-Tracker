import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
import { DEFAULT_CATEGORIES } from '@tracker/shared';

const prisma = new PrismaClient();

export async function seedDefaultCategoriesAndSettings(
  tx: Pick<PrismaClient, 'category' | 'userSettings'>,
  userId: string
): Promise<void> {
  for (const cat of DEFAULT_CATEGORIES) {
    const normalizedName = cat.name.trim().toLowerCase();
    await tx.category.upsert({
      where: {
        userId_normalizedName: {
          userId,
          normalizedName,
        },
      },
      update: {},
      create: {
        userId,
        name: cat.name,
        normalizedName,
        icon: cat.icon,
        colorToken: cat.colorToken,
        isDefault: true,
        isArchived: false,
      },
    });
  }

  await tx.userSettings.upsert({
    where: { userId },
    update: {},
    create: {
      userId,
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
}

async function main(): Promise<void> {
  const existingUsers = await prisma.user.findMany({ select: { id: true, email: true } });

  if (existingUsers.length > 0) {
    for (const user of existingUsers) {
      await prisma.$transaction(async (tx) => {
        await seedDefaultCategoriesAndSettings(tx, user.id);
      });
    }
    console.log(`Seeded default categories and settings idempotently for ${existingUsers.length} user(s).`);
    return;
  }

  const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const displayName = process.env.INITIAL_ADMIN_NAME?.trim() || 'Owner';
  const password = process.env.INITIAL_ADMIN_PASSWORD;

  if (!email || !password || password.length < 10) {
    console.log(
      'No users exist yet and INITIAL_ADMIN_PASSWORD (>=10 chars) is unset. Skipping user creation; complete setup via /setup.'
    );
    return;
  }

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        displayName,
        passwordHash,
      },
    });
    await seedDefaultCategoriesAndSettings(tx, user.id);
    await tx.auditEvent.create({
      data: {
        userId: user.id,
        eventType: 'SETUP',
        metadata: { via: 'cli-seed' },
      },
    });
  });

  console.log(`Initial owner account created for ${email} with default categories and settings (zero fake transactions).`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
