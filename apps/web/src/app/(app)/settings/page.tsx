import { getTranslations } from 'next-intl/server';

import { Settings } from '@/features/settings/settings';

export async function generateMetadata() {
  const t = await getTranslations('settings');
  return { title: t('title') };
}

export default function SettingsPage() {
  return <Settings />;
}
