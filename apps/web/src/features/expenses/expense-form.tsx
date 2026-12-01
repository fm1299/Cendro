'use client';

import {
  type CreateExpense,
  type Expense,
  expenseSchema,
  FIELD_LIMITS,
  todayInTimeZone,
  type UpdateExpense,
} from '@expenses/shared';
import { ApiError } from '@expenses/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { v7 as uuidv7 } from 'uuid';

import { CategorySelect } from '@/components/category-select';
import { CurrencySelect } from '@/components/currency-select';
import { FormError } from '@/components/form-error';
import { MoneyInput } from '@/components/money-input';
import { TagPicker } from '@/components/tag-picker';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { EXPENSES_QUERY_KEY, REPORTS_QUERY_KEY } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form';
import { useCategories } from '@/lib/use-categories';
import { useMe } from '@/lib/use-me';
import { useTags } from '@/lib/use-tags';

import {
  buildCreateExpense,
  buildUpdateExpense,
  emptyExpenseValues,
  expenseResolver,
  expenseToValues,
  type ExpenseFormValues,
} from './expense-values';

type Props = { mode: 'create' } | { mode: 'edit'; expense: Expense };

/** The form field that the API's name for a field belongs to. */
const FORM_FIELD: Record<string, keyof ExpenseFormValues> = {
  amountMinor: 'amount',
  currency: 'currency',
  occurredOn: 'occurredOn',
  categoryId: 'categoryId',
  merchant: 'merchant',
  note: 'note',
  tagIds: 'tagIds',
  fxRate: 'fxRate',
};

/** Records a new expense, or changes one. Shows nothing until what it needs to start from is loaded. */
export function ExpenseForm(props: Props) {
  const me = useMe();
  const categories = useCategories();
  const tags = useTags();

  if (!me.data || !categories.data || !tags.data) {
    return null;
  }
  return (
    <ExpenseFormFields
      {...props}
      defaultCurrency={me.data.defaultCurrency}
      timeZone={me.data.timeZone}
      categories={categories.data}
      tags={tags.data}
    />
  );
}

type FieldsProps = Props & {
  defaultCurrency: string;
  timeZone: string;
  categories: NonNullable<ReturnType<typeof useCategories>['data']>;
  tags: NonNullable<ReturnType<typeof useTags>['data']>;
};

function ExpenseFormFields(props: FieldsProps) {
  const { defaultCurrency, timeZone, categories, tags } = props;
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const original = props.mode === 'edit' ? props.expense : null;
  // Chosen once, when the form opens. Sending the same request again, as a double click does, creates nothing new.
  const [id] = useState(() => original?.id ?? uuidv7());
  const [current, setCurrent] = useState(original);
  const context = useMemo(() => ({ defaultCurrency, locale }), [defaultCurrency, locale]);

  const build = (values: ExpenseFormValues) =>
    current ? buildUpdateExpense(values, current, context) : buildCreateExpense(values, id, context);

  const form = useForm<ExpenseFormValues>({
    resolver: expenseResolver<ExpenseFormValues>(build, t),
    defaultValues: current
      ? expenseToValues(current, locale)
      : emptyExpenseValues(defaultCurrency, todayInTimeZone(timeZone)),
  });
  const currency = useWatch({ control: form.control, name: 'currency' });
  const conversion = currency !== defaultCurrency;

  const save = useMutation({
    mutationFn: (values: ExpenseFormValues): Promise<Expense> => {
      const built = build(values);
      if (!built.success) {
        return Promise.reject(new Error('The form was not valid'));
      }
      return current
        ? api.expenses.update(id, built.data as UpdateExpense)
        : api.expenses.create(built.data as CreateExpense);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: EXPENSES_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: REPORTS_QUERY_KEY }),
      ]);
      toast.success(t(current ? 'expenses.form.updated' : 'expenses.form.created'));
      router.push('/expenses');
    },
    onError: (error) => {
      applyServerErrors(error, form.setError, t, (path) => FORM_FIELD[path.split('.')[0] ?? ''] ?? null);
      if (error instanceof ApiError && error.code === 'FX_RATE_UNAVAILABLE') {
        form.setError('fxRate', { type: error.code, message: t('errors.FX_RATE_UNAVAILABLE') });
      }
    },
  });

  const conflict =
    save.error instanceof ApiError && save.error.code === 'VERSION_CONFLICT' ? save.error : null;
  /** The expense as it is now, which another device or tab changed since this one was opened. */
  const latestParse = conflict ? expenseSchema.safeParse(conflict.details.current) : null;
  const latest = latestParse?.success ? latestParse.data : null;

  return (
    <Form {...form}>
      <form
        onSubmit={(event) =>
          void form.handleSubmit((values) => {
            save.mutate(values);
          })(event)
        }
        noValidate
        className="grid max-w-2xl gap-5"
      >
        <FormError message={save.isError ? errorMessage(t, save.error) : null} />
        {latest && (
          <Button
            type="button"
            variant="outline"
            className="justify-self-start"
            onClick={() => {
              setCurrent(latest);
              form.reset(expenseToValues(latest, locale));
              save.reset();
            }}
          >
            {t('expenses.form.loadLatest')}
          </Button>
        )}

        <div className="grid gap-5 sm:grid-cols-[2fr_1fr]">
          <FormField
            control={form.control}
            name="amount"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('expenses.form.amount')}</FormLabel>
                <FormControl>
                  <MoneyInput
                    currency={currency}
                    name={field.name}
                    ref={field.ref}
                    onBlur={field.onBlur}
                    value={field.value}
                    onChange={(value) => {
                      field.onChange(value.text);
                    }}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="currency"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('expenses.form.currency')}</FormLabel>
                <FormControl>
                  <CurrencySelect {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {conversion && (
          <FormField
            control={form.control}
            name="fxRate"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('expenses.form.fxRate')}</FormLabel>
                <FormControl>
                  <Input inputMode="decimal" autoComplete="off" {...field} />
                </FormControl>
                <FormDescription>
                  {t('expenses.form.fxRateHint', { currency, defaultCurrency })}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <FormField
          control={form.control}
          name="occurredOn"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('expenses.form.date')}</FormLabel>
              <FormControl>
                <Input type="date" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="merchant"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('expenses.form.merchant')}</FormLabel>
              <FormControl>
                <Input maxLength={FIELD_LIMITS.merchant} autoComplete="off" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="categoryId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('expenses.form.category')}</FormLabel>
              <FormControl>
                <CategorySelect categories={categories} value={field.value} onValueChange={field.onChange} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="tagIds"
          render={({ field }) => (
            <FormItem role="group" aria-labelledby={`${field.name}-label`}>
              <span id={`${field.name}-label`} className="text-sm leading-none font-medium">
                {t('expenses.form.tags')}
              </span>
              <TagPicker
                tags={tags}
                value={field.value}
                onChange={field.onChange}
                max={FIELD_LIMITS.tagsPerExpense}
              />
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="note"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('expenses.form.note')}</FormLabel>
              <FormControl>
                <Textarea maxLength={FIELD_LIMITS.note} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex gap-3">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? t('common.saving') : t('common.save')}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              router.push('/expenses');
            }}
          >
            {t('common.cancel')}
          </Button>
        </div>
      </form>
    </Form>
  );
}
