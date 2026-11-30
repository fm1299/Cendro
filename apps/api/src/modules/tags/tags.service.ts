import type { CreateTag, Tag, UpdateTag } from '@expenses/shared';
import { Injectable } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error';
import { toTag } from './domain/tag';
import { TagsRepository } from './tags.repository';

@Injectable()
export class TagsService {
  constructor(private readonly tags: TagsRepository) {}

  async list(userId: string): Promise<Tag[]> {
    const records = await this.tags.list(userId);
    return records.map(toTag);
  }

  /** Whether the user has every one of these tags. The ids must not repeat. */
  async allExist(userId: string, ids: string[]): Promise<boolean> {
    return (await this.tags.count(userId, ids)) === ids.length;
  }

  /** `created` is false when this repeats a request that already succeeded. */
  create(userId: string, input: CreateTag): Promise<{ tag: Tag; created: boolean }> {
    return this.tags.withLock(userId, async (locked) => {
      const existing = await locked.find(input.id);
      if (!existing) {
        return { tag: toTag(await locked.insert(input)), created: true };
      }
      if (existing.deletedAt !== null || existing.name !== input.name) {
        throw new AppError('ID_CONFLICT');
      }
      return { tag: toTag(existing), created: false };
    });
  }

  update(userId: string, id: string, { expectedVersion, name }: UpdateTag): Promise<Tag> {
    return this.tags.withLock(userId, async (locked) => {
      const current = await locked.find(id);
      if (current?.deletedAt !== null) {
        throw new AppError('NOT_FOUND');
      }
      if (current.version !== expectedVersion) {
        throw new AppError('VERSION_CONFLICT', { details: { current: toTag(current) } });
      }
      // Nothing to write, so nothing for other devices to pull.
      if (name === undefined || name === current.name) {
        return toTag(current);
      }
      return toTag(await locked.update(id, { name }));
    });
  }

  /** A soft delete, so that other devices learn of it. Safe to repeat. */
  delete(userId: string, id: string): Promise<void> {
    return this.tags.withLock(userId, async (locked) => {
      const current = await locked.find(id);
      if (!current) {
        throw new AppError('NOT_FOUND');
      }
      if (current.deletedAt === null) {
        await locked.update(id, { deletedAt: new Date() });
      }
    });
  }
}
