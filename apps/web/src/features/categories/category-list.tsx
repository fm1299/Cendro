'use client';

import type { Category } from '@expenses/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Pencil, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { CATEGORIES_QUERY_KEY, useCategories } from '@/lib/use-categories';

import { CategoryFormDialog } from './category-form';

function CategoryRow({ category }: { category: Category }) {
  const t = useTranslations('categories');
  const root = useTranslations();
  const queryClient = useQueryClient();
  const archived = category.archivedAt !== null;

  const toggle = useMutation({
    mutationFn: () =>
      archived ? api.categories.unarchive(category.id) : api.categories.archive(category.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY });
      toast.success(t(archived ? 'unarchived' : 'archivedDone', { name: category.name }));
    },
    onError: (error) => {
      toast.error(errorMessage(root, error));
    },
  });

  return (
    <li className="flex items-center gap-3 py-3" data-testid="category-row">
      <span
        className="size-4 shrink-0 rounded-full border"
        style={{ backgroundColor: category.color }}
        aria-hidden
      />
      <span className={archived ? 'text-muted-foreground' : 'font-medium'}>{category.name}</span>
      {archived && <Badge variant="secondary">{t('archivedBadge')}</Badge>}
      <span className="ml-auto flex gap-1">
        <CategoryFormDialog category={category}>
          <Button variant="ghost" size="icon" aria-label={t('edit', { name: category.name })}>
            <Pencil aria-hidden />
          </Button>
        </CategoryFormDialog>
        <Button
          variant="ghost"
          size="icon"
          disabled={toggle.isPending}
          aria-label={t(archived ? 'unarchive' : 'archive', { name: category.name })}
          onClick={() => {
            toggle.mutate();
          }}
        >
          {archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
        </Button>
      </span>
    </li>
  );
}

export function CategoryList() {
  const t = useTranslations();
  const categories = useCategories();
  const all = (categories.data ?? []).filter(({ deletedAt }) => deletedAt === null);
  const active = all.filter(({ archivedAt }) => archivedAt === null);
  const archived = all.filter(({ archivedAt }) => archivedAt !== null);

  return (
    <section aria-labelledby="categories-heading" className="grid gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2 id="categories-heading" className="text-xl font-semibold">
          {t('categories.title')}
        </h2>
        <CategoryFormDialog>
          <Button>
            <Plus aria-hidden />
            {t('categories.new')}
          </Button>
        </CategoryFormDialog>
      </div>

      {categories.isPending && (
        <div className="grid gap-2" role="status" aria-label={t('common.loading')}>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-10 w-full" />
          ))}
        </div>
      )}
      {categories.isError && (
        <div role="alert" className="grid justify-items-start gap-3">
          <p className="text-destructive">{errorMessage(t, categories.error)}</p>
          <Button
            variant="outline"
            onClick={() => {
              void categories.refetch();
            }}
          >
            {t('common.retry')}
          </Button>
        </div>
      )}
      {categories.data && (
        <>
          <ul className="divide-y rounded-xl border px-4" aria-label={t('categories.activeList')}>
            {active.map((category) => (
              <CategoryRow key={category.id} category={category} />
            ))}
          </ul>
          {archived.length > 0 && (
            <div className="grid gap-2">
              <h3 className="text-sm font-medium text-muted-foreground">{t('categories.archivedTitle')}</h3>
              <ul className="divide-y rounded-xl border px-4" aria-label={t('categories.archivedList')}>
                {archived.map((category) => (
                  <CategoryRow key={category.id} category={category} />
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
