'use client';

import { type LoginRequest, loginRequestSchema } from '@expenses/shared';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';

import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { schemaResolver } from '@/lib/form';
import { safeRedirectPath } from '@/lib/routes';
import { useSetMe } from '@/lib/use-me';

export function LoginForm() {
  const t = useTranslations();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const setMe = useSetMe();

  const form = useForm<LoginRequest>({
    resolver: schemaResolver(loginRequestSchema, t),
    defaultValues: { email: '', password: '' },
  });

  const signIn = useMutation({
    mutationFn: api.session.login,
    onSuccess: ({ user }) => {
      setMe(user);
      router.replace(safeRedirectPath(next));
      router.refresh();
    },
  });

  return (
    <Form {...form}>
      <form
        onSubmit={(event) =>
          void form.handleSubmit((values) => {
            signIn.mutate(values);
          })(event)
        }
        noValidate
        className="grid gap-4"
      >
        <FormError message={signIn.isError ? errorMessage(t, signIn.error) : null} />
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('auth.login.email')}</FormLabel>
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
              <FormLabel>{t('auth.login.password')}</FormLabel>
              <FormControl>
                <Input type="password" autoComplete="current-password" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" disabled={signIn.isPending}>
          {signIn.isPending ? t('auth.login.submitting') : t('auth.login.submit')}
        </Button>
        <p className="text-center text-sm">
          <Link href="/forgot-password" className="underline underline-offset-4">
            {t('auth.login.forgot')}
          </Link>
        </p>
        <p className="text-center text-sm text-muted-foreground">
          {t('auth.login.noAccount')}{' '}
          <Link href="/register" className="font-medium text-foreground underline underline-offset-4">
            {t('auth.login.register')}
          </Link>
        </p>
      </form>
    </Form>
  );
}
