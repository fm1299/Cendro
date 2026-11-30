import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';

import { AppError } from '../../common/errors/app-error';
import type { Database, Transaction } from '../../infra/db/client';
import { DB } from '../../infra/db/db.module';
import { violatedUniqueConstraint } from '../../infra/db/errors';
import { categories, defaultCategories } from '../../infra/db/schema';
import { bumpVersion, lockUserWrites } from '../../infra/db/sync-version';
import type { CategoryRecord } from './domain/category';

export type NewCategory = Pick<CategoryRecord, 'id' | 'name' | 'color' | 'icon'>;

export type CategoryChanges = Partial<Pick<CategoryRecord, 'name' | 'color' | 'icon' | 'archivedAt'>>;

/** One user's categories while their writes are locked. Every write allocates a sync version. */
export type LockedCategories = {
  find: (id: string) => Promise<CategoryRecord | null>;
  insert: (category: NewCategory) => Promise<CategoryRecord>;
  update: (id: string, changes: CategoryChanges) => Promise<CategoryRecord>;
};

const columns = {
  id: categories.id,
  name: categories.name,
  color: categories.color,
  icon: categories.icon,
  defaultKey: categories.defaultKey,
  archivedAt: categories.archivedAt,
  version: categories.version,
  updatedAt: categories.updatedAt,
  deletedAt: categories.deletedAt,
};

function written(rows: CategoryRecord[]): CategoryRecord {
  const [row] = rows;
  if (!row) {
    throw new Error('The category was not written');
  }
  return row;
}

function lockedCategories(tx: Transaction, userId: string): LockedCategories {
  const owned = (id: string) => and(eq(categories.userId, userId), eq(categories.id, id));

  return {
    find: async (id) => {
      const [row] = await tx.select(columns).from(categories).where(owned(id));
      return row ?? null;
    },

    insert: async (category) => {
      const version = await bumpVersion(tx, userId);
      return written(
        await tx
          .insert(categories)
          .values({ ...category, userId, version })
          .returning(columns),
      );
    },

    update: async (id, changes) => {
      const version = await bumpVersion(tx, userId);
      return written(
        await tx
          .update(categories)
          .set({ ...changes, version })
          .where(owned(id))
          .returning(columns),
      );
    },
  };
}

@Injectable()
export class CategoriesRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  list(userId: string, { includeArchived }: { includeArchived: boolean }): Promise<CategoryRecord[]> {
    return this.db
      .select(columns)
      .from(categories)
      .where(
        and(
          eq(categories.userId, userId),
          isNull(categories.deletedAt),
          includeArchived ? undefined : isNull(categories.archivedAt),
        ),
      )
      .orderBy(sql`lower(${categories.name})`, asc(categories.id));
  }

  /** The category if the user has it and it isn't deleted. */
  async find(userId: string, id: string): Promise<CategoryRecord | null> {
    const [row] = await this.db
      .select(columns)
      .from(categories)
      .where(and(eq(categories.userId, userId), eq(categories.id, id), isNull(categories.deletedAt)));
    return row ?? null;
  }

  /** Runs `work` in a transaction that the user's other writes wait for. */
  async withLock<T>(userId: string, work: (locked: LockedCategories) => Promise<T>): Promise<T> {
    try {
      return await this.db.transaction(async (tx) => {
        await lockUserWrites(tx, userId);
        return work(lockedCategories(tx, userId));
      });
    } catch (error) {
      switch (violatedUniqueConstraint(error)) {
        case 'categories_user_id_name_active_uq':
          throw new AppError('NAME_TAKEN', { cause: error });
        // The caller looked for the id among the user's own rows first, so it belongs to someone else.
        case 'categories_pkey':
          throw new AppError('ID_CONFLICT', { cause: error });
        default:
          throw error;
      }
    }
  }

  /**
   * Copies the templates the user doesn't have yet (ADR-0010). A template whose name the user already took is
   * skipped.
   */
  async copyDefaults(userId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await lockUserWrites(tx, userId);
      const copied = await tx
        .select({ key: categories.defaultKey })
        .from(categories)
        .where(and(eq(categories.userId, userId), isNotNull(categories.defaultKey)));
      const have = new Set(copied.map((row) => row.key));
      const templates = await tx.select().from(defaultCategories).orderBy(asc(defaultCategories.sortOrder));

      for (const { key, name, color, icon } of templates.filter((template) => !have.has(template.key))) {
        // A version each: a pull that stops between two rows sharing one would skip the second.
        const version = await bumpVersion(tx, userId);
        await tx
          .insert(categories)
          .values({ id: uuidv7(), userId, defaultKey: key, name, color, icon, version })
          .onConflictDoNothing();
      }
    });
  }
}
