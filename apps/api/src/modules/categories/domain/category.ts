import type { Category } from '@expenses/shared';

export type CategoryRecord = {
  id: string;
  name: string;
  color: string;
  icon: string | null;
  defaultKey: string | null;
  archivedAt: Date | null;
  version: number;
  updatedAt: Date;
  deletedAt: Date | null;
};

export function toCategory(record: CategoryRecord): Category {
  return {
    id: record.id,
    name: record.name,
    color: record.color,
    icon: record.icon,
    defaultKey: record.defaultKey,
    archivedAt: record.archivedAt?.toISOString() ?? null,
    version: record.version,
    updatedAt: record.updatedAt.toISOString(),
    deletedAt: record.deletedAt?.toISOString() ?? null,
  };
}
