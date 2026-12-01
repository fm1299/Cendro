'use client';

import { type RegisterRequest, registerRequestSchema } from '@expenses/shared';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';

import { CurrencySelect } from '@/components/currency-select';
import { FormError } from '@/components/form-error';
import { browserTimeZone, TimeZoneSelect } from '@/components/time-zone-select';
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
import { applyServerErrors, schemaResolver } from '@/lib/form';
import { DEFAULT_APP_PATH } from '@/lib/routes';
import { useSetMe } from '@/lib/use-me';

export function RegisterForm() {
  const t = useTranslations();
  const router = useRouter();
  const setMe = useSetMe();

  const form = useForm<RegisterRequest>({
    resolver: schemaResolver(registerRequestSchema, t),
    defaultValues: { email: '', password: '', defaultCurrency: 'USD', timeZone: '' },
  });

  // The server can't know the browser's time zone, so it is filled in once the page is in the browser.
  const { setValue } = form;
  useEffect(() => {
    setValue('timeZone', browserTimeZone());
  }, [setValue]);

  const register = useMutation({
    mutationFn: api.session.register,
    onSuccess: ({ user }) => {
      setMe(user);
      router.replace(DEFAULT_APP_PATH);
      router.refresh();
    },
    onError: (error) => {
      applyServerErrors(error, form.setError, t);
    },
  });

  return (
    <Form {...form}>
      <form
        onSubmit={(event) =>
          void form.handleSubmit((values) => {
            register.mutate(values);
          })(event)
        }
        noValidate
        className="grid gap-4"
      >
        <FormError message={register.isError ? errorMessage(t, register.error) : null} />
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('auth.register.email')}</FormLabel>
              <FormControl>
                <Input type="email" autoComplete="email" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('auth.register.password')}</FormLabel>
              <FormControl>
                <Input type="password" autoComplete="new-password" {...field} />
              </FormControl>
              <FormDescription>{t('auth.register.passwordHint')}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="defaultCurrency"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('auth.register.currency')}</FormLabel>
              <FormControl>
                <CurrencySelect {...field} />
              </FormControl>
              <FormDescription>{t('auth.register.currencyHint')}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="timeZone"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('auth.register.timeZone')}</FormLabel>
              <FormControl>
                <TimeZoneSelect {...field} value={field.value} />
              </FormControl>
              <FormDescription>{t('auth.register.timeZoneHint')}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" disabled={register.isPending}>
          {register.isPending ? t('auth.register.submitting') : t('auth.register.submit')}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          {t('auth.register.haveAccount')}{' '}
          <Link href="/login" className="font-medium text-foreground underline underline-offset-4">
            {t('auth.register.signIn')}
          </Link>
        </p>
      </form>
    </Form>
  );
}
