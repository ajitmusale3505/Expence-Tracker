import { Prisma } from '@prisma/client';
import type { PaymentMethod } from '@tracker/shared';
import { parsePgDateOnly, toPrismaPaymentMethod } from '../lib/mappers.js';
import { prisma } from '../lib/prisma.js';

export interface ExpenseQueryFilters {
  userId: string;
  q?: string;
  from?: string;
  to?: string;
  categoryId?: string;
  paymentMethod?: PaymentMethod;
  minMinor?: number;
  maxMinor?: number;
  includeDeleted?: boolean;
  sortBy: 'expenseDate' | 'amountMinor' | 'itemName' | 'category' | 'paymentMethod';
  sortDir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

async function buildExpenseWhere(filters: ExpenseQueryFilters): Promise<Prisma.ExpenseWhereInput> {
  const where: Prisma.ExpenseWhereInput = {
    userId: filters.userId,
    ...(filters.includeDeleted ? {} : { deletedAt: null }),
  };

  if (filters.from || filters.to) {
    where.expenseDate = {
      ...(filters.from ? { gte: parsePgDateOnly(filters.from) } : {}),
      ...(filters.to ? { lte: parsePgDateOnly(filters.to) } : {}),
    };
  }

  if (filters.categoryId) {
    where.categoryId = filters.categoryId;
  }

  if (filters.paymentMethod) {
    where.paymentMethod = toPrismaPaymentMethod(filters.paymentMethod);
  }

  if (filters.minMinor !== undefined || filters.maxMinor !== undefined) {
    where.amountMinor = {
      ...(filters.minMinor !== undefined ? { gte: BigInt(filters.minMinor) } : {}),
      ...(filters.maxMinor !== undefined ? { lte: BigInt(filters.maxMinor) } : {}),
    };
  }

  if (filters.q && filters.q.trim().length > 0) {
    const pattern = `%${filters.q.trim()}%`;
    const matchedRows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM expenses
      WHERE user_id = ${filters.userId}::uuid
        AND (
          item_name ILIKE ${pattern}
          OR COALESCE(merchant, '') ILIKE ${pattern}
          OR COALESCE(notes, '') ILIKE ${pattern}
          OR array_to_string(tags, ' ') ILIKE ${pattern}
        )
    `;
    where.id = { in: matchedRows.map((r) => r.id) };
  }

  return where;
}

function buildOrderBy(
  sortBy: ExpenseQueryFilters['sortBy'],
  sortDir: ExpenseQueryFilters['sortDir']
): Prisma.ExpenseOrderByWithRelationInput[] {
  const dir = sortDir;
  switch (sortBy) {
    case 'amountMinor':
      return [{ amountMinor: dir }, { expenseDate: 'desc' }, { id: 'desc' }];
    case 'itemName':
      return [{ itemName: dir }, { expenseDate: 'desc' }, { id: 'desc' }];
    case 'category':
      return [{ category: { name: dir } }, { expenseDate: 'desc' }, { id: 'desc' }];
    case 'paymentMethod':
      return [{ paymentMethod: dir }, { expenseDate: 'desc' }, { id: 'desc' }];
    case 'expenseDate':
    default:
      return [{ expenseDate: dir }, { createdAt: dir }, { id: dir }];
  }
}

export const expenseRepository = {
  async listFiltered(filters: ExpenseQueryFilters) {
    const where = await buildExpenseWhere(filters);
    const orderBy = buildOrderBy(filters.sortBy, filters.sortDir);
    const skip = (filters.page - 1) * filters.pageSize;

    const [items, aggregate] = await prisma.$transaction([
      prisma.expense.findMany({
        where,
        orderBy,
        skip,
        take: filters.pageSize,
        include: {
          category: {
            select: { name: true, colorToken: true, icon: true },
          },
        },
      }),
      prisma.expense.aggregate({
        where,
        _sum: { amountMinor: true },
        _count: { _all: true },
      }),
    ]);

    return {
      items,
      filteredCount: aggregate._count._all,
      filteredTotalMinor: aggregate._sum.amountMinor ?? 0n,
    };
  },

  findOwnedById(userId: string, id: string, includeDeleted = false) {
    return prisma.expense.findFirst({
      where: {
        id,
        userId,
        ...(includeDeleted ? {} : { deletedAt: null }),
      },
      include: {
        category: {
          select: { name: true, colorToken: true, icon: true },
        },
      },
    });
  },
};
