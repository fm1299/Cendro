'use client';

import type { Expense } from '@expenses/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';

import { FormError } from '@/components/form-error';
import { Money } from '@/components/money';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { EXPENSES_QUERY_KEY, REPORTS_QUERY_KEY } from '@/lib/query-keys';

type Props = {
  expense: Expense;
  /** What opens the dialog. By default, a button with a bin. */
  children?: ReactNode;
  onDeleted?: () => void;
};

/** Asks before deleting an expense, since it can't be brought back from here. */
export function DeleteExpenseDialog({ expense, children, onDeleted }: Props) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const label = expense.merchant ?? t('expenses.table.noMerchant');

  const remove = useMutation({
    mutationFn: () => api.expenses.delete(expense.id),
    onSuccess: async () => {
      setOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: EXPENSES_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: REPORTS_QUERY_KEY }),
      ]);
      toast.success(t('expenses.delete.done'));
      onDeleted?.();
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          remove.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        {children ?? (
          <Button variant="ghost" size="icon" aria-label={t('expenses.delete.button', { merchant: label })}>
            <Trash2 aria-hidden />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent closeLabel={t('common.close')}>
        <DialogHeader>
          <DialogTitle>{t('expenses.delete.title')}</DialogTitle>
          <DialogDescription>
            {t.rich('expenses.delete.description', {
              merchant: label,
              amount: () => <Money amountMinor={expense.amountMinor} currency={expense.currency} />,
            })}
          </DialogDescription>
        </DialogHeader>
        <FormError message={remove.isError ? errorMessage(t, remove.error) : null} />
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setOpen(false);
            }}
          >
            {t('common.cancel')}
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => {
              remove.mutate();
            }}
          >
            {remove.isPending ? t('expenses.delete.deleting') : t('common.delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
