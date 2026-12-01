'use client';

import type { Category } from '@expenses/shared';
import { useTranslations } from 'next-intl';
import type * as React from 'react';

import { Select } from '@/components/ui/select';

export const NO_CATEGORY_VALUE = 'none';

type Props = Omit<React.ComponentProps<'select'>, 'children' | 'value' | 'onChange'> & {
  categories: readonly Category[];
  /** A category's id, or `none`. */
  value: string;
  onValueChange: (value: string) => void;
};

/**
 * Chooses a category, or none. Archived and deleted categories are not offered, except the one already
 * chosen, so that an expense keeps showing the category it has. It is the browser's own select, which
 * screen readers, keyboards and phones already know how to use.
 */
export function CategorySelect({ categories, value, onValueChange, ...props }: Props) {
  const t = useTranslations('common');
  const choices = categories.filter(
    (category) => (category.archivedAt === null && category.deletedAt === null) || category.id === value,
  );

  return (
    <Select
      {...props}
      value={value}
      onChange={(event) => {
        onValueChange(event.target.value);
      }}
    >
      <option value={NO_CATEGORY_VALUE}>{t('uncategorized')}</option>
      {choices.map((category) => (
        <option key={category.id} value={category.id}>
          {category.name}
          {category.archivedAt !== null && ` (${t('archived')})`}
        </option>
      ))}
    </Select>
  );
}
