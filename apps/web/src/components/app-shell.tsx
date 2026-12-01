'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChartPie, LogOut, Receipt, Settings, Tags, User } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useMe } from '@/lib/use-me';

const NAVIGATION = [
  { href: '/dashboard', labelKey: 'dashboard', icon: ChartPie },
  { href: '/expenses', labelKey: 'expenses', icon: Receipt },
  { href: '/categories', labelKey: 'categories', icon: Tags },
  { href: '/settings', labelKey: 'settings', icon: Settings },
] as const;

/** The frame of every signed-in page: navigation on the side, the user's menu on top. */
export function AppShell({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const me = useMe();

  const signOut = useMutation({
    mutationFn: api.session.logout,
    // The cookies are cleared whether or not the API could be told. A full page load drops everything the
    // signed-in pages had, and cancels the requests still under way, which would otherwise be refused.
    onSettled: () => {
      void queryClient.cancelQueries();
      window.location.assign('/login');
    },
  });

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-background p-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {t('common.skipToContent')}
      </a>
      <aside className="border-b md:w-56 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex items-center justify-between p-4 md:block">
          <Link href="/dashboard" className="text-lg font-semibold tracking-tight">
            {t('common.appName')}
          </Link>
        </div>
        <nav aria-label={t('nav.label')} className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:pb-0">
          {NAVIGATION.map(({ href, labelKey, icon: Icon }) => {
            const current = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors hover:bg-accent',
                  current && 'bg-accent text-accent-foreground',
                )}
              >
                <Icon className="size-4" aria-hidden />
                {t(`nav.${labelKey}`)}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-end gap-2 border-b px-4 py-2">
          <ThemeToggle />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label={t('nav.userMenu')}>
                <User aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel className="max-w-56 truncate">{me.data?.email ?? '…'}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  signOut.mutate();
                }}
              >
                <LogOut aria-hidden />
                {t('nav.signOut')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <main id="main" tabIndex={-1} className="flex-1 p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
