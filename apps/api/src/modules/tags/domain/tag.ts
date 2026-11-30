import type { Tag } from '@expenses/shared';

export type TagRecord = {
  id: string;
  name: string;
  version: number;
  updatedAt: Date;
  deletedAt: Date | null;
};

export function toTag(record: TagRecord): Tag {
  return {
    id: record.id,
    name: record.name,
    version: record.version,
    updatedAt: record.updatedAt.toISOString(),
    deletedAt: record.deletedAt?.toISOString() ?? null,
  };
}
