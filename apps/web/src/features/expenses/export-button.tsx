'use client';

import { Download } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

import type { ExpenseFilters } from './filters';

/**
 * Saves the expenses the filters match as a CSV file. It is a link, so the browser downloads the file as it
 * arrives instead of the page holding all of it, and the session's cookies go along with the request.
 */
export function ExportButton({ filters }: { filters: ExpenseFilters }) {
  const t = useTranslations('expenses');

  return (
    <Button asChild variant="outline">
      <a href={api.expenses.exportCsvUrl(filters)} download="expenses.csv">
        <Download aria-hidden />
        {t('export')}
      </a>
    </Button>
  );
}
