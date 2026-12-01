import { getTranslations } from 'next-intl/server';

import { EditExpense } from '@/features/expenses/edit-expense';

export async function generateMetadata() {
  const t = await getTranslations('expenses.form');
  return { title: t('editTitle') };
}

export default async function EditExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditExpense id={id} />;
}
