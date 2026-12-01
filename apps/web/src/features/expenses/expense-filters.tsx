'use client';

import { parseAmount, toDecimalString } from '@expenses/shared';
import { useTranslations } from 'next-intl';
import { type SyntheticEvent, useId, useState } from 'react';

import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCategories } from '@/lib/use-categories';
import { useTags } from '@/lib/use-tags';

import { DEFAULT_SORT, type ExpenseFilters } from './filters';

const SORTS = [
  { value: 'occurredOn:desc', sort: 'occurredOn', order: 'desc', labelKey: 'newest' },
  { value: 'occurredOn:asc', sort: 'occurredOn', order: 'asc', labelKey: 'oldest' },
  { value: 'amount:desc', sort: 'amount', order: 'desc', labelKey: 'highest' },
  { value: 'amount:asc', sort: 'amount', order: 'asc', labelKey: 'lowest' },
  { value: 'createdAt:desc', sort: 'createdAt', order: 'desc', labelKey: 'recentlyAdded' },
] as const;

type FormState = {
  q: string;
  from: string;
  to: string;
  category: string;
  tag: string;
  min: string;
  max: string;
  sort: string;
};

function initialState(filters: ExpenseFilters, currency: string): FormState {
  const decimal = (amountMinor: number | undefined) =>
    amountMinor === undefined ? '' : toDecimalString({ amountMinor, currency });
  return {
    q: filters.q ?? '',
    from: filters.from ?? '',
    to: filters.to ?? '',
    category: filters.categoryId?.[0] ?? '',
    tag: filters.tagId?.[0] ?? '',
    min: decimal(filters.minAmount),
    max: decimal(filters.maxAmount),
    sort: `${filters.sort ?? DEFAULT_SORT.sort}:${filters.order ?? DEFAULT_SORT.order}`,
  };
}

type Errors = Partial<Record<'from' | 'to' | 'min' | 'max', string>>;

type Props = {
  filters: ExpenseFilters;
  /** The user's default currency, which the amounts are in. */
  currency: string;
  onApply: (filters: ExpenseFilters) => void;
};

/**
 * The filters as a form: they apply when it is submitted. It starts from `filters` and is meant to be
 * remounted, with a new `key`, when they change from outside.
 */
export function ExpenseFilterForm({ filters, currency, onApply }: Props) {
  const t = useTranslations('expenses.filters');
  const tv = useTranslations('validation');
  const id = useId();
  const categories = useCategories();
  const tags = useTags();
  const [state, setState] = useState(() => initialState(filters, currency));
  const [errors, setErrors] = useState<Errors>({});

  const set = (name: keyof FormState) => (event: { target: { value: string } }) => {
    setState((current) => ({ ...current, [name]: event.target.value }));
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const found: Errors = {};
    const amount = (name: 'min' | 'max'): number | undefined => {
      const text = state[name].trim();
      if (text === '') {
        return undefined;
      }
      const parsed = parseAmount(text, currency);
      if (!parsed.ok) {
        found[name] = tv('invalid');
        return undefined;
      }
      return parsed.amountMinor;
    };
    const minAmount = amount('min');
    const maxAmount = amount('max');
    if (state.from !== '' && state.to !== '' && state.from > state.to) {
      found.to = t('dateOrder');
    }
    setErrors(found);
    if (Object.keys(found).length > 0) {
      return;
    }

    const sort = SORTS.find(({ value }) => value === state.sort) ?? SORTS[0];
    const q = state.q.trim();
    onApply({
      ...(q !== '' && { q }),
      ...(state.from !== '' && { from: state.from }),
      ...(state.to !== '' && { to: state.to }),
      ...(state.category !== '' && { categoryId: [state.category] }),
      ...(state.tag !== '' && { tagId: [state.tag] }),
      ...(minAmount !== undefined && { minAmount }),
      ...(maxAmount !== undefined && { maxAmount }),
      sort: sort.sort,
      order: sort.order,
    });
  };

  const field = (name: string) => `${id}-${name}`;
  const errorId = (name: string) => `${id}-${name}-error`;
  const activeCategories = (categories.data ?? []).filter(
    ({ archivedAt, deletedAt, id: categoryId }) =>
      (archivedAt === null && deletedAt === null) || state.category === categoryId,
  );

  return (
    <form onSubmit={submit} noValidate aria-label={t('label')} className="grid gap-4 rounded-xl border p-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={field('q')}>{t('search')}</Label>
          <Input
            id={field('q')}
            type="search"
            value={state.q}
            onChange={set('q')}
            placeholder={t('searchPlaceholder')}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={field('from')}>{t('from')}</Label>
          <Input id={field('from')} type="date" value={state.from} onChange={set('from')} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={field('to')}>{t('to')}</Label>
          <Input
            id={field('to')}
            type="date"
            value={state.to}
            onChange={set('to')}
            aria-invalid={errors.to !== undefined}
            aria-describedby={errors.to ? errorId('to') : undefined}
          />
          {errors.to && (
            <p id={errorId('to')} role="alert" className="text-sm text-destructive">
              {errors.to}
            </p>
          )}
        </div>
        <div className="grid gap-2">
          <Label htmlFor={field('category')}>{t('category')}</Label>
          <Select id={field('category')} value={state.category} onChange={set('category')}>
            <option value="">{t('allCategories')}</option>
            <option value="none">{t('uncategorized')}</option>
            {activeCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={field('tag')}>{t('tag')}</Label>
          <Select id={field('tag')} value={state.tag} onChange={set('tag')}>
            <option value="">{t('allTags')}</option>
            {(tags.data ?? [])
              .filter((tag) => tag.deletedAt === null)
              .map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
          </Select>
        </div>
        {(['min', 'max'] as const).map((name) => (
          <div key={name} className="grid gap-2">
            <Label htmlFor={field(name)}>{t(name === 'min' ? 'minAmount' : 'maxAmount', { currency })}</Label>
            <Input
              id={field(name)}
              inputMode="decimal"
              value={state[name]}
              onChange={set(name)}
              aria-invalid={errors[name] !== undefined}
              aria-describedby={errors[name] ? errorId(name) : undefined}
            />
            {errors[name] && (
              <p id={errorId(name)} role="alert" className="text-sm text-destructive">
                {errors[name]}
              </p>
            )}
          </div>
        ))}
        <div className="grid gap-2">
          <Label htmlFor={field('sort')}>{t('sort')}</Label>
          <Select id={field('sort')} value={state.sort} onChange={set('sort')}>
            {SORTS.map(({ value, labelKey }) => (
              <option key={value} value={value}>
                {t(`sortOptions.${labelKey}`)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit">{t('apply')}</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            onApply({});
          }}
        >
          {t('clear')}
        </Button>
      </div>
    </form>
  );
}
