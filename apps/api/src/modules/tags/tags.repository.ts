import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { AppError } from '../../common/errors/app-error';
import type { Database, Transaction } from '../../infra/db/client';
import { DB } from '../../infra/db/db.module';
import { violatedUniqueConstraint } from '../../infra/db/errors';
import { tags } from '../../infra/db/schema';
import { bumpVersion, lockUserWrites } from '../../infra/db/sync-version';
import type { TagRecord } from './domain/tag';

export type NewTag = Pick<TagRecord, 'id' | 'name'>;

export type TagChanges = Partial<Pick<TagRecord, 'name' | 'deletedAt'>>;

/** One user's tags while their writes are locked. Every write allocates a sync version. */
export type LockedTags = {
  find: (id: string) => Promise<TagRecord | null>;
  insert: (tag: NewTag) => Promise<TagRecord>;
  update: (id: string, changes: TagChanges) => Promise<TagRecord>;
};

const columns = {
  id: tags.id,
  name: tags.name,
  version: tags.version,
  updatedAt: tags.updatedAt,
  deletedAt: tags.deletedAt,
};

function written(rows: TagRecord[]): TagRecord {
  const [row] = rows;
  if (!row) {
    throw new Error('The tag was not written');
  }
  return row;
}

function lockedTags(tx: Transaction, userId: string): LockedTags {
  const owned = (id: string) => and(eq(tags.userId, userId), eq(tags.id, id));

  return {
    find: async (id) => {
      const [row] = await tx.select(columns).from(tags).where(owned(id));
      return row ?? null;
    },

    insert: async (tag) => {
      const version = await bumpVersion(tx, userId);
      return written(
        await tx
          .insert(tags)
          .values({ ...tag, userId, version })
          .returning(columns),
      );
    },

    update: async (id, changes) => {
      const version = await bumpVersion(tx, userId);
      return written(
        await tx
          .update(tags)
          .set({ ...changes, version })
          .where(owned(id))
          .returning(columns),
      );
    },
  };
}

@Injectable()
export class TagsRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  list(userId: string): Promise<TagRecord[]> {
    return this.db
      .select(columns)
      .from(tags)
      .where(and(eq(tags.userId, userId), isNull(tags.deletedAt)))
      .orderBy(sql`lower(${tags.name})`, asc(tags.id));
  }

  async count(userId: string, ids: string[]): Promise<number> {
    return this.db.$count(tags, and(eq(tags.userId, userId), inArray(tags.id, ids), isNull(tags.deletedAt)));
  }

  /** Runs `work` in a transaction that the user's other writes wait for. */
  async withLock<T>(userId: string, work: (locked: LockedTags) => Promise<T>): Promise<T> {
    try {
      return await this.db.transaction(async (tx) => {
        await lockUserWrites(tx, userId);
        return work(lockedTags(tx, userId));
      });
    } catch (error) {
      switch (violatedUniqueConstraint(error)) {
        case 'tags_user_id_name_active_uq':
          throw new AppError('NAME_TAKEN', { cause: error });
        // The caller looked for the id among the user's own rows first, so it belongs to someone else.
        case 'tags_pkey':
          throw new AppError('ID_CONFLICT', { cause: error });
        default:
          throw error;
      }
    }
  }
}
