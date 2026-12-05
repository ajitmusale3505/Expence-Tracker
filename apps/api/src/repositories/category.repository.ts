import { prisma } from '../lib/prisma.js';

export const categoryRepository = {
  findAllByUser(userId: string, includeArchived: boolean) {
    return prisma.category.findMany({
      where: {
        userId,
        ...(includeArchived ? {} : { isArchived: false }),
      },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
  },

  findOwnedById(userId: string, id: string) {
    return prisma.category.findFirst({
      where: { id, userId },
    });
  },

  findByNormalizedName(userId: string, normalizedName: string) {
    return prisma.category.findUnique({
      where: {
        userId_normalizedName: {
          userId,
          normalizedName,
        },
      },
    });
  },

  create(data: {
    userId: string;
    name: string;
    normalizedName: string;
    icon: string;
    colorToken: string;
  }) {
    return prisma.category.create({
      data: {
        ...data,
        isDefault: false,
        isArchived: false,
      },
    });
  },

  updateOwned(
    id: string,
    data: {
      name?: string;
      normalizedName?: string;
      icon?: string;
      colorToken?: string;
      isArchived?: boolean;
    }
  ) {
    return prisma.category.update({
      where: { id },
      data,
    });
  },
};
