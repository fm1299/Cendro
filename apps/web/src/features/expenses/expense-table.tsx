'use client';

import type { Category, Expense } from '@expenses/shared';
import { Pencil } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Money } from '@/components/money';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatLocalDate } from '@/lib/format';

type Props = {
  expenses: Expense[];
  categories: ReadonlyMap<string, Category>;
  /** The user's default currency, which amounts in another currency are converted to. */
  defaultCurrency: string;
  /** Extra actions for a row, such as deleting it. */
  renderActions?: (expense: Expense) => ReactNode;
};

function CategoryLabel({ category }: { category: Category | undefined }) {
  const t = useTranslations('common');
  if (!category) {
    return <span className="text-muted-foreground">{t('uncategorized')}</span>;
  }
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className="size-3 shrink-0 rounded-full border"
        style={{ backgroundColor: category.color }}
        aria-hidden
      />
      {category.name}
    </span>
  );
}

export function ExpenseTable({ expenses, categories, defaultCurrency, renderActions }: Props) {
  const t = useTranslations('expenses.table');
  const locale = useLocale();

  return (
    <Table>
      <TableCaption className="sr-only">{t('caption')}</TableCaption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col">{t('date')}</TableHead>
          <TableHead scope="col">{t('merchant')}</TableHead>
          <TableHead scope="col">{t('category')}</TableHead>
          <TableHead scope="col" className="text-right">
            {t('amount')}
          </TableHead>
          <TableHead scope="col">
            <span className="sr-only">{t('actions')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {expenses.map((expense) => (
          <TableRow key={expense.id} data-testid="expense-row">
            <TableCell className="whitespace-nowrap">{formatLocalDate(expense.occurredOn, locale)}</TableCell>
            <TableCell className="max-w-64">
              <Link
                href={`/expenses/${expense.id}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {expense.merchant ?? t('noMerchant')}
              </Link>
              {expense.note && <p className="truncate text-xs text-muted-foreground">{expense.note}</p>}
            </TableCell>
            <TableCell>
              <CategoryLabel category={expense.categoryId ? categories.get(expense.categoryId) : undefined} />
            </TableCell>
            <TableCell className="text-right whitespace-nowrap tabular-nums">
              <Money amountMinor={expense.amountMinor} currency={expense.currency} />
              {expense.currency !== defaultCurrency && (
                <span className="block text-xs text-muted-foreground">
                  ≈ <Money amountMinor={expense.amountDefaultMinor} currency={expense.defaultCurrency} />
                </span>
              )}
            </TableCell>
            <TableCell className="text-right whitespace-nowrap">
              <Button asChild variant="ghost" size="icon">
                <Link
                  href={`/expenses/${expense.id}`}
                  aria-label={t('edit', { merchant: expense.merchant ?? t('noMerchant') })}
                >
                  <Pencil aria-hidden />
                </Link>
              </Button>
              {renderActions?.(expense)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
