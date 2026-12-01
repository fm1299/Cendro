'use client';

import type { Category, ReportSummary } from '@expenses/shared';
import { useTranslations } from 'next-intl';

import { Money } from '@/components/money';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Props = {
  summary: ReportSummary;
  categories: ReadonlyMap<string, Category>;
};

/** The month at a glance: what was spent, on how many expenses, and where most of it went. */
export function SummaryCards({ summary, categories }: Props) {
  const t = useTranslations('dashboard.cards');
  const common = useTranslations('common');
  const biggest = summary.byCategory[0];
  const biggestName = biggest
    ? ((biggest.categoryId ? categories.get(biggest.categoryId)?.name : undefined) ?? common('uncategorized'))
    : null;

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Card>
        <CardHeader>
          <CardDescription>{t('total')}</CardDescription>
          <CardTitle as="h3" className="text-3xl tabular-nums" data-testid="month-total">
            <Money amountMinor={summary.totalMinor} currency={summary.currency} />
          </CardTitle>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader>
          <CardDescription>{t('count')}</CardDescription>
          <CardTitle as="h3" className="text-3xl tabular-nums" data-testid="month-count">
            {summary.count}
          </CardTitle>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader>
          <CardDescription>{t('biggest')}</CardDescription>
          <CardTitle as="h3" className="text-3xl">
            {biggestName ?? t('none')}
          </CardTitle>
        </CardHeader>
        {biggest && (
          <CardContent className="text-sm text-muted-foreground">
            <Money amountMinor={biggest.totalMinor} currency={summary.currency} /> ·{' '}
            {t('share', { pct: biggest.pctOfTotal })}
          </CardContent>
        )}
      </Card>
    </div>
  );
}
