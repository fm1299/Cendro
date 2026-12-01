'use client';

import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { EXPENSES_QUERY_KEY } from '@/lib/query-keys';

import { DeleteExpenseDialog } from './delete-expense-dialog';
import { ExpenseForm } from './expense-form';

export function EditExpense({ id }: { id: string }) {
  const t = useTranslations();
  const router = useRouter();
  const expense = useQuery({
    queryKey: [...EXPENSES_QUERY_KEY, 'detail', id],
    queryFn: () => api.expenses.get(id),
    // A form that is being edited should not be replaced by a refetch.
    refetchOnMount: 'always',
    staleTime: Infinity,
  });

  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{t('expenses.form.editTitle')}</h1>
        {expense.data && (
          <DeleteExpenseDialog
            expense={expense.data}
            onDeleted={() => {
              router.push('/expenses');
            }}
          >
            <Button variant="outline">
              <Trash2 aria-hidden />
              {t('common.delete')}
            </Button>
          </DeleteExpenseDialog>
        )}
      </div>

      {expense.isPending && (
        <div className="grid max-w-2xl gap-4" role="status" aria-label={t('common.loading')}>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-10 w-full" />
          ))}
        </div>
      )}
      {expense.isError && (
        <div role="alert" className="grid justify-items-start gap-3">
          <p className="text-destructive">{errorMessage(t, expense.error)}</p>
          <Button asChild variant="outline">
            <Link href="/expenses">{t('expenses.form.backToList')}</Link>
          </Button>
        </div>
      )}
      {expense.data && <ExpenseForm key={expense.data.version} mode="edit" expense={expense.data} />}
    </div>
  );
}
