import { conflictError, notFoundError } from '../lib/errors.js';
import { mapCategoryToDto } from '../lib/mappers.js';
import { categoryRepository } from '../repositories/category.repository.js';

export async function listCategories(userId: string, includeArchived = false) {
  const rows = await categoryRepository.findAllByUser(userId, includeArchived);
  return rows.map(mapCategoryToDto);
}

export async function createCategory(
  userId: string,
  input: { name: string; icon: string; colorToken: string }
) {
  const trimmedName = input.name.trim();
  const normalizedName = trimmedName.toLowerCase();

  const existing = await categoryRepository.findByNormalizedName(userId, normalizedName);
  if (existing) {
    throw conflictError('A category with this name already exists.', {
      name: 'Category name already exists.',
    });
  }

  const created = await categoryRepository.create({
    userId,
    name: trimmedName,
    normalizedName,
    icon: input.icon,
    colorToken: input.colorToken,
  });
  return mapCategoryToDto(created);
}

export async function updateCategory(
  userId: string,
  categoryId: string,
  input: { name?: string; icon?: string; colorToken?: string; isArchived?: boolean }
) {
  const owned = await categoryRepository.findOwnedById(userId, categoryId);
  if (!owned) {
    throw notFoundError('Category not found.');
  }

  let name: string | undefined;
  let normalizedName: string | undefined;
  if (input.name !== undefined) {
    name = input.name.trim();
    normalizedName = name.toLowerCase();
    if (normalizedName !== owned.normalizedName) {
      const duplicate = await categoryRepository.findByNormalizedName(userId, normalizedName);
      if (duplicate && duplicate.id !== owned.id) {
        throw conflictError('A category with this name already exists.', {
          name: 'Category name already exists.',
        });
      }
    }
  }

  const updated = await categoryRepository.updateOwned(owned.id, {
    name,
    normalizedName,
    icon: input.icon,
    colorToken: input.colorToken,
    isArchived: input.isArchived,
  });

  return mapCategoryToDto(updated);
}
