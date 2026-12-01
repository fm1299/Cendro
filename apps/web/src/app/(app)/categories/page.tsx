import { getTranslations } from 'next-intl/server';

import { CategoryList } from '@/features/categories/category-list';
import { TagManager } from '@/features/tags/tag-manager';

export async function generateMetadata() {
  const t = await getTranslations('categories');
  return { title: t('pageTitle') };
}

export default async function CategoriesPage() {
  const t = await getTranslations('categories');

  return (
    <div className="grid max-w-2xl gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">{t('pageTitle')}</h1>
      <CategoryList />
      <TagManager />
    </div>
  );
}
