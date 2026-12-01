'use client';

import { useTranslations } from 'next-intl';

import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/error-message';
import { useMe } from '@/lib/use-me';

import { DangerZone } from './danger-zone';
import { DataExport } from './data-export';
import { ProfileForm } from './profile-form';

export function Settings() {
  const t = useTranslations();
  const me = useMe();

  return (
    <div className="grid gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">{t('settings.title')}</h1>

      <section aria-labelledby="profile-heading" className="grid gap-4">
        <h2 id="profile-heading" className="text-xl font-semibold">
          {t('settings.profile.title')}
        </h2>
        {me.isPending && (
          <div className="grid max-w-xl gap-4" role="status" aria-label={t('common.loading')}>
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        )}
        {me.isError && (
          <p role="alert" className="text-destructive">
            {errorMessage(t, me.error)}
          </p>
        )}
        {/* Remounted when the account changes elsewhere, so that the form shows what is stored. */}
        {me.data && <ProfileForm key={me.dataUpdatedAt} me={me.data} />}
      </section>

      <DataExport />
      <DangerZone />
    </div>
  );
}
