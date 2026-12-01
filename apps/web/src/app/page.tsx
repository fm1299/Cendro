import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';

export default async function HomePage() {
  const t = await getTranslations('home');

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-6 p-6 text-center">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <h1 className="text-4xl font-bold tracking-tight">{t('title')}</h1>
      <p className="text-lg text-muted-foreground">{t('subtitle')}</p>
      <div className="flex gap-3">
        <Button asChild size="lg">
          <Link href="/login">{t('signIn')}</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/register">{t('register')}</Link>
        </Button>
      </div>
    </main>
  );
}
