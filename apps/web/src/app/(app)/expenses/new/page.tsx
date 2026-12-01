import { getTranslations } from 'next-intl/server';

import { ExpenseForm } from '@/features/expenses/expense-form';

export async function generateMetadata() {
  const t = await getTranslations('expenses.form');
  return { title: t('newTitle') };
}

export default async function NewExpensePage() {
  const t = await getTranslations('expenses.form');

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t('newTitle')}</h1>
      <ExpenseForm mode="create" />
    </div>
  );
}
