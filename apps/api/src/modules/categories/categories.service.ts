import type { Category, CreateCategory, UpdateCategory } from '@expenses/shared';
import { Injectable } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error';
import { CategoriesRepository, type LockedCategories } from './categories.repository';
import { type CategoryRecord, toCategory } from './domain/category';

/** A category that isn't deleted. Someone else's is as missing as one that doesn't exist. */
async function findLive(locked: LockedCategories, id: string): Promise<CategoryRecord> {
  const category = await locked.find(id);
  if (category?.deletedAt !== null) {
    throw new AppError('NOT_FOUND');
  }
  return category;
}

@Injectable()
export class CategoriesService {
  constructor(private readonly categories: CategoriesRepository) {}

  async list(userId: string, options: { includeArchived: boolean }): Promise<Category[]> {
    const records = await this.categories.list(userId, options);
    return records.map(toCategory);
  }

  /** Whether the user's category with this id can be given to something new. Null if they have none. */
  async statusOf(userId: string, id: string): Promise<'active' | 'archived' | null> {
    const category = await this.categories.find(userId, id);
    if (!category) {
      return null;
    }
    return category.archivedAt === null ? 'active' : 'archived';
  }

  /** `created` is false when this repeats a request that already succeeded. */
  create(userId: string, input: CreateCategory): Promise<{ category: Category; created: boolean }> {
    const values = { ...input, icon: input.icon ?? null };

    return this.categories.withLock(userId, async (locked) => {
      const existing = await locked.find(values.id);
      if (!existing) {
        return { category: toCategory(await locked.insert(values)), created: true };
      }
      const same =
        existing.deletedAt === null &&
        existing.name === values.name &&
        existing.color === values.color &&
        existing.icon === values.icon;
      if (!same) {
        throw new AppError('ID_CONFLICT');
      }
      return { category: toCategory(existing), created: false };
    });
  }

  update(userId: string, id: string, { expectedVersion, ...changes }: UpdateCategory): Promise<Category> {
    return this.categories.withLock(userId, async (locked) => {
      const current = await findLive(locked, id);
      if (current.version !== expectedVersion) {
        throw new AppError('VERSION_CONFLICT', { details: { current: toCategory(current) } });
      }
      const { name = current.name, color = current.color, icon = current.icon } = changes;
      // Nothing to write, so nothing for other devices to pull.
      if (name === current.name && color === current.color && icon === current.icon) {
        return toCategory(current);
      }
      return toCategory(await locked.update(id, { name, color, icon }));
    });
  }

  /** Archiving hides a category from pickers while the expenses that use it keep it. Safe to repeat. */
  setArchived(userId: string, id: string, archived: boolean): Promise<Category> {
    return this.categories.withLock(userId, async (locked) => {
      const current = await findLive(locked, id);
      if ((current.archivedAt !== null) === archived) {
        return toCategory(current);
      }
      return toCategory(await locked.update(id, { archivedAt: archived ? new Date() : null }));
    });
  }

  /** Gives a new account its starting categories. Safe to repeat. */
  copyDefaults(userId: string): Promise<void> {
    return this.categories.copyDefaults(userId);
  }
}
