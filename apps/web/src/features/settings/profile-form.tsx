'use client';

import { type Me, updateMeSchema } from '@expenses/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';

import { CurrencySelect } from '@/components/currency-select';
import { FormError } from '@/components/form-error';
import { TimeZoneSelect } from '@/components/time-zone-select';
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
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { applyServerErrors, issueMessage } from '@/lib/form';
import { EXPENSES_QUERY_KEY, REPORTS_QUERY_KEY } from '@/lib/query-keys';
import { useSetMe } from '@/lib/use-me';

import { formatThresholds, parseThresholds } from './thresholds';

type Values = { defaultCurrency: string; timeZone: string; thresholds: string };

const profileSchema = updateMeSchema.pick({ defaultCurrency: true, timeZone: true, budgetThresholds: true });

function valuesOf(me: Me): Values {
  return {
    defaultCurrency: me.defaultCurrency,
    timeZone: me.timeZone,
    thresholds: formatThresholds(me.budgetThresholds),
  };
}

/** The settings that shape how money and days are read: the default currency, the time zone, the alerts. */
export function ProfileForm({ me }: { me: Me }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const setMe = useSetMe();

  const form = useForm<Values>({
    defaultValues: valuesOf(me),
    resolver: (values) => {
      const thresholds = parseThresholds(values.thresholds);
      const parsed = profileSchema.safeParse({
        defaultCurrency: values.defaultCurrency,
        timeZone: values.timeZone,
        budgetThresholds: thresholds ?? undefined,
      });
      const errors: Record<string, { type: string; message: string }> = {};
      if (thresholds === null) {
        errors.thresholds = { type: 'invalid', message: t('settings.profile.thresholdsInvalid') };
      }
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const field = issue.path[0] === 'budgetThresholds' ? 'thresholds' : String(issue.path[0]);
          // A list that could not be read has been described already.
          if (!(field in errors)) {
            errors[field] = { type: issue.code, message: issueMessage(t, issue) };
          }
        }
      }
      return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} };
    },
  });

  const save = useMutation({
    mutationFn: (values: Values) =>
      api.me.update({
        defaultCurrency: values.defaultCurrency,
        timeZone: values.timeZone,
        budgetThresholds: parseThresholds(values.thresholds) ?? me.budgetThresholds,
      }),
    onSuccess: async (updated) => {
      setMe(updated);
      form.reset(valuesOf(updated));
      // What the dashboard and the lists show depends on the time zone and the currency.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: EXPENSES_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: REPORTS_QUERY_KEY }),
      ]);
      toast.success(t('settings.profile.saved'));
    },
    onError: (error) => {
      applyServerErrors(error, form.setError, t, (path) =>
        path === 'budgetThresholds' ? 'thresholds' : (path as keyof Values),
      );
    },
  });

  const currencyChanged = useWatch({ control: form.control, name: 'defaultCurrency' }) !== me.defaultCurrency;

  return (
    <Form {...form}>
      <form
        onSubmit={(event) =>
          void form.handleSubmit((values) => {
            save.mutate(values);
          })(event)
        }
        noValidate
        className="grid max-w-xl gap-5"
      >
        <FormError message={save.isError ? errorMessage(t, save.error) : null} />
        <FormField
          control={form.control}
          name="defaultCurrency"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('settings.profile.currency')}</FormLabel>
              <FormControl>
                <CurrencySelect {...field} />
              </FormControl>
              <FormDescription>
                {currencyChanged ? t('settings.profile.currencyChanged') : t('settings.profile.currencyHint')}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="timeZone"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('settings.profile.timeZone')}</FormLabel>
              <FormControl>
                <TimeZoneSelect {...field} value={field.value} />
              </FormControl>
              <FormDescription>{t('settings.profile.timeZoneHint')}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="thresholds"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('settings.profile.thresholds')}</FormLabel>
              <FormControl>
                <Input inputMode="numeric" autoComplete="off" {...field} />
              </FormControl>
              <FormDescription>{t('settings.profile.thresholdsHint')}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button
          type="submit"
          className="justify-self-start"
          disabled={save.isPending || !form.formState.isDirty}
        >
          {save.isPending ? t('common.saving') : t('common.save')}
        </Button>
      </form>
    </Form>
  );
}
