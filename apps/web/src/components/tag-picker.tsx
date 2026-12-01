'use client';

import type { Tag } from '@expenses/shared';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';

type Props = {
  tags: readonly Tag[];
  /** The ids of the tags that are on. */
  value: readonly string[];
  onChange: (value: string[]) => void;
  /** No more than this many can be on at once. */
  max: number;
  'aria-labelledby'?: string;
};

/** Switches tags on and off. Tags that were deleted are left out unless they are on. */
export function TagPicker({ tags, value, onChange, max, ...aria }: Props) {
  const t = useTranslations('expenses.form');
  const shown = tags.filter((tag) => tag.deletedAt === null || value.includes(tag.id));
  const full = value.length >= max;

  if (shown.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('noTags')}</p>;
  }
  return (
    <div role="group" className="flex flex-wrap gap-2" {...aria}>
      {shown.map((tag) => {
        const on = value.includes(tag.id);
        return (
          <button
            key={tag.id}
            type="button"
            aria-pressed={on}
            disabled={!on && full}
            onClick={() => {
              onChange(on ? value.filter((id) => id !== tag.id) : [...value, tag.id]);
            }}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
              on ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent',
            )}
          >
            {on && <Check className="size-3" aria-hidden />}
            {tag.name}
          </button>
        );
      })}
    </div>
  );
}
