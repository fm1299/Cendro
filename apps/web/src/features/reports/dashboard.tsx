'use client';

import { addMonths, todayInTimeZone } from '@expenses/shared';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/error-message';
import { formatMonth } from '@/lib/format';
import { useCategories } from '@/lib/use-categories';
import { useMe } from '@/lib/use-me';

import { CategoryBreakdown } from './category-breakdown';
import { SummaryCards } from './summary-cards';
import { useSummary } from './use-summary';

const MONTH = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;

const shiftMonth = (month: string, by: number) => addMonths(`${month}-01`, by).slice(0, 7);

/** The month's spending, with arrows to look at the months around it. */
export function Dashboard() {
  const t = useTranslations('dashboard');
  const tAll = useTranslations();
  const locale = useLocale();
  const me = useMe();
  const categories = useCategories();
  const requested = useSearchParams().get('month');

  const currentMonth = me.data ? todayInTimeZone(me.data.timeZone).slice(0, 7) : null;
  const month = requested && MONTH.test(requested) ? requested : currentMonth;
  const summary = useSummary(month);

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <Button asChild>
          <Link href="/expenses/new">
            <Plus aria-hidden />
            {tAll('expenses.new')}
          </Link>
        </Button>
      </div>

      {month && (
        <nav aria-label={t('monthNav')} className="flex items-center gap-2">
          <Button asChild variant="outline" size="icon">
            <Link href={`/dashboard?month=${shiftMonth(month, -1)}`} aria-label={t('previousMonth')}>
              <ChevronLeft aria-hidden />
            </Link>
          </Button>
          <h2
            className="min-w-40 text-center text-lg font-medium"
            aria-live="polite"
            data-testid="month-name"
          >
            {formatMonth(month, locale)}
          </h2>
          {month === currentMonth ? (
            <Button variant="outline" size="icon" disabled aria-label={t('nextMonth')}>
              <ChevronRight aria-hidden />
            </Button>
          ) : (
            <Button asChild variant="outline" size="icon">
              <Link href={`/dashboard?month=${shiftMonth(month, 1)}`} aria-label={t('nextMonth')}>
                <ChevronRight aria-hidden />
              </Link>
            </Button>
          )}
        </nav>
      )}

      {(!month || summary.isPending) && !summary.isError && (
        <div className="grid gap-4" role="status" aria-label={tAll('common.loading')}>
          <div className="grid gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-64" />
        </div>
      )}
      {summary.isError && (
        <div role="alert" className="grid justify-items-start gap-3">
          <p className="text-destructive">{errorMessage(tAll, summary.error)}</p>
          <Button
            variant="outline"
            onClick={() => {
              void summary.refetch();
            }}
          >
            {tAll('common.retry')}
          </Button>
        </div>
      )}
      {month && summary.data && (
        <>
          <SummaryCards summary={summary.data} categories={categories.byId} />
          {summary.data.count === 0 ? (
            <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
              {t('empty', { month: formatMonth(month, locale) })}
            </p>
          ) : (
            <CategoryBreakdown summary={summary.data} categories={categories.byId} />
          )}
        </>
      )}
    </div>
  );
}
