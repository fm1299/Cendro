'use client';

import type { Category, ReportSummary } from '@expenses/shared';
import { useLocale, useTranslations } from 'next-intl';
import { Pie, PieChart, ResponsiveContainer } from 'recharts';

import { Money } from '@/components/money';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

/** For expenses without a category. */
const UNCATEGORIZED_COLOR = '#64748B';

type Props = {
  summary: ReportSummary;
  categories: ReadonlyMap<string, Category>;
};

/** Where the month's money went: a ring for the proportions, and a table with the same numbers for reading. */
export function CategoryBreakdown({ summary, categories }: Props) {
  const t = useTranslations('dashboard.breakdown');
  const common = useTranslations('common');
  const locale = useLocale();

  const slices = summary.byCategory.map((row) => {
    const category = row.categoryId ? categories.get(row.categoryId) : undefined;
    const color = category?.color ?? UNCATEGORIZED_COLOR;
    return {
      key: row.categoryId ?? 'none',
      name: category?.name ?? common('uncategorized'),
      color,
      // Where the ring reads the colour of each slice from.
      fill: color,
      ...row,
    };
  });
  const percent = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return (
    <section aria-labelledby="breakdown-heading" className="grid gap-4">
      <h2 id="breakdown-heading" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <div className="grid items-center gap-6 md:grid-cols-[minmax(0,18rem)_1fr]">
        {/* The table has everything the ring shows, so the ring is only for looking at. */}
        <div aria-hidden className="h-64" data-testid="breakdown-chart">
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 256, height: 256 }}>
            <PieChart accessibilityLayer={false}>
              <Pie
                data={slices}
                dataKey="totalMinor"
                nameKey="name"
                innerRadius="62%"
                outerRadius="100%"
                paddingAngle={1}
                stroke="none"
                isAnimationActive={false}
                // The ring is not for the keyboard: the table beside it has the same numbers.
                rootTabIndex={-1}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <Table>
          <TableCaption className="sr-only">{t('caption')}</TableCaption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead scope="col">{t('category')}</TableHead>
              <TableHead scope="col" className="text-right">
                {t('expenses')}
              </TableHead>
              <TableHead scope="col" className="text-right">
                {t('amount')}
              </TableHead>
              <TableHead scope="col" className="text-right">
                {t('share')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {slices.map((slice) => (
              <TableRow key={slice.key} data-testid="breakdown-row">
                <TableCell>
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="size-3 shrink-0 rounded-full border"
                      style={{ backgroundColor: slice.color }}
                      aria-hidden
                    />
                    {slice.name}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{slice.count}</TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">
                  <Money amountMinor={slice.totalMinor} currency={summary.currency} />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {percent.format(slice.pctOfTotal / 100)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
