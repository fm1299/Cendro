import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { Dashboard } from '@/features/reports/dashboard';

export async function generateMetadata() {
  const t = await getTranslations('dashboard');
  return { title: t('title') };
}

export default function DashboardPage() {
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  );
}
