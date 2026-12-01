'use client';

import { ApiError } from '@expenses/api-client';
import { passwordSchema } from '@expenses/shared';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { useForm } from 'react-hook-form';

import { FormError } from '@/components/form-error';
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

type Values = { newPassword: string; confirmPassword: string };

const subscribe = (notify: () => void) => {
  window.addEventListener('hashchange', notify);
  return () => {
    window.removeEventListener('hashchange', notify);
  };
};

/** The token the link in the email carries after its #, which no server ever sees. */
const readToken = () => new URLSearchParams(window.location.hash.slice(1)).get('token');

const isBadLink = (error: unknown) =>
  error instanceof ApiError && error.errors.some(({ path }) => path === 'token');

export function ResetPasswordForm() {
  const t = useTranslations();
  // Only the browser has the address's fragment, so it is not known while the server renders, which is what
  // undefined stands for. The token stays in the address, which is where it arrived and nowhere else.
  const token = useSyncExternalStore(subscribe, readToken, () => undefined);

  const form = useForm<Values>({
    defaultValues: { newPassword: '', confirmPassword: '' },
    resolver: (values) => {
      const errors: Record<string, { type: string; message: string }> = {};
      const password = passwordSchema.safeParse(values.newPassword);
      if (!password.success) {
        const [issue] = password.error.issues;
        errors.newPassword = { type: issue?.code ?? 'invalid', message: issue ? issueMessage(t, issue) : '' };
      } else if (values.confirmPassword !== values.newPassword) {
        errors.confirmPassword = { type: 'mismatch', message: t('auth.reset.mismatch') };
      }
      return Object.keys(errors).length > 0 ? { values: {}, errors } : { values, errors: {} };
    },
  });

  const reset = useMutation({
    mutationFn: async ({ newPassword }: Values) => {
      if (!token) {
        throw new Error('There is no token');
      }
      await api.session.resetPassword({ token, newPassword });
      // Every session has ended, this browser's too. This clears the cookies that still point at it.
      await api.session.logout().catch(() => undefined);
    },
    onSuccess: () => {
      // Used up, so there is no reason to keep it in the address, the history or a screenshot.
      window.history.replaceState(null, '', window.location.pathname);
    },
    onError: (error) => {
      applyServerErrors(error, form.setError, t, (path) => (path === 'newPassword' ? 'newPassword' : null));
    },
  });

  if (token === undefined) {
    return null;
  }

  if (reset.isSuccess) {
    return (
      <div role="status" className="grid gap-4">
        <CircleCheck className="size-8 text-primary" aria-hidden />
        <p>{t('auth.reset.done')}</p>
        <Button asChild>
          <Link href="/login">{t('auth.reset.signIn')}</Link>
        </Button>
      </div>
    );
  }

  if (token === null || isBadLink(reset.error)) {
    return (
      <div role="alert" className="grid gap-4">
        <p>{t('auth.reset.badLink')}</p>
        <Button asChild>
          <Link href="/forgot-password">{t('auth.reset.askAgain')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <Form {...form}>
      <form
        onSubmit={(event) =>
          void form.handleSubmit((values) => {
            reset.mutate(values);
          })(event)
        }
        noValidate
        className="grid gap-4"
      >
        <FormError message={reset.isError ? errorMessage(t, reset.error) : null} />
        <FormField
          control={form.control}
          name="newPassword"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('auth.reset.newPassword')}</FormLabel>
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
          name="confirmPassword"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('auth.reset.confirmPassword')}</FormLabel>
              <FormControl>
                <Input type="password" autoComplete="new-password" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" disabled={reset.isPending}>
          {reset.isPending ? t('auth.reset.submitting') : t('auth.reset.submit')}
        </Button>
      </form>
    </Form>
  );
}
