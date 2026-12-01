'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/error-message';
import { useCategories } from '@/lib/use-categories';
import { useMe } from '@/lib/use-me';

import { DeleteExpenseDialog } from './delete-expense-dialog';
import { ExpenseFilterForm } from './expense-filters';
import { ExpenseTable } from './expense-table';
import { ExportButton } from './export-button';
import { activeFilterCount, filtersToSearch, parseFilters } from './filters';
import { useExpenses } from './use-expenses';

export function ExpenseList() {
  const t = useTranslations();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const me = useMe();
  const categories = useCategories();

  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  const search = filtersToSearch(filters);
  const expenses = useExpenses(filters);

  const rows = expenses.data?.pages.flatMap((page) => page.items) ?? [];
  const defaultCurrency = me.data?.defaultCurrency;

  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{t('expenses.title')}</h1>
        <div className="flex gap-2">
          <ExportButton filters={filters} />
          <Button asChild>
            <Link href="/expenses/new">
              <Plus aria-hidden />
              {t('expenses.new')}
            </Link>
          </Button>
        </div>
      </div>

      {defaultCurrency && (
        <ExpenseFilterForm
          // Remounted when the address changes, so that the form starts from what it now says.
          key={search}
          filters={filters}
          currency={defaultCurrency}
          onApply={(next) => {
            const query = filtersToSearch(next);
            router.replace(query === '' ? pathname : `${pathname}?${query}`);
          }}
        />
      )}

      <section aria-label={t('expenses.results')} aria-busy={expenses.isPending}>
        {expenses.isPending || !defaultCurrency ? (
          <div className="grid gap-2" role="status" aria-label={t('common.loading')}>
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        ) : expenses.isError ? (
          <div role="alert" className="grid justify-items-start gap-3">
            <p className="text-destructive">{errorMessage(t, expenses.error)}</p>
            <Button
              variant="outline"
              onClick={() => {
                void expenses.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
            {activeFilterCount(filters) > 0 ? t('expenses.emptyFiltered') : t('expenses.empty')}
          </p>
        ) : (
          <div className="grid gap-4">
            <ExpenseTable
              expenses={rows}
              categories={categories.byId}
              defaultCurrency={defaultCurrency}
              renderActions={(expense) => <DeleteExpenseDialog expense={expense} />}
            />
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {t('expenses.shown', { count: rows.length })}
              </p>
              {expenses.hasNextPage && (
                <Button
                  variant="outline"
                  disabled={expenses.isFetchingNextPage}
                  onClick={() => {
                    void expenses.fetchNextPage();
                  }}
                >
                  {expenses.isFetchingNextPage ? t('common.loading') : t('expenses.loadMore')}
                </Button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
