import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { ExpenseList } from '@/features/expenses/expense-list';

export async function generateMetadata() {
  const t = await getTranslations('expenses');
  return { title: t('title') };
}

export default function ExpensesPage() {
  return (
    <Suspense>
      <ExpenseList />
    </Suspense>
  );
}
