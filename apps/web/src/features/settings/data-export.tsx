'use client';

import { Download } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

/** A copy of everything the user has stored (NFR-PRIV-1), saved by the browser as it arrives. */
export function DataExport() {
  const t = useTranslations('settings.data');

  return (
    <section aria-labelledby="data-heading" className="grid max-w-xl gap-3">
      <h2 id="data-heading" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-sm text-muted-foreground">{t('description')}</p>
      <Button asChild variant="outline" className="justify-self-start">
        <a href={api.me.exportUrl()} download="expenses-data.json">
          <Download aria-hidden />
          {t('download')}
        </a>
      </Button>
    </section>
  );
}
