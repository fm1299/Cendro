'use client';

import { type ForgotPasswordRequest, forgotPasswordRequestSchema } from '@expenses/shared';
import { useMutation } from '@tanstack/react-query';
import { MailCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useForm } from 'react-hook-form';

import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { schemaResolver } from '@/lib/form';

export function ForgotPasswordForm() {
  const t = useTranslations();
  const form = useForm<ForgotPasswordRequest>({
    resolver: schemaResolver(forgotPasswordRequestSchema, t),
    defaultValues: { email: '' },
  });

  const request = useMutation({ mutationFn: api.session.forgotPassword });

  // The same words whether or not there is an account, which is what the server does too.
  if (request.isSuccess) {
    return (
      <div role="status" className="grid gap-4">
        <MailCheck className="size-8 text-primary" aria-hidden />
        <p>{t('auth.forgot.sent', { email: form.getValues('email') })}</p>
        <Button asChild variant="outline">
          <Link href="/login">{t('auth.forgot.backToSignIn')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <Form {...form}>
      <form
        onSubmit={(event) =>
          void form.handleSubmit((values) => {
            request.mutate(values);
          })(event)
        }
        noValidate
        className="grid gap-4"
      >
        <FormError message={request.isError ? errorMessage(t, request.error) : null} />
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('auth.forgot.email')}</FormLabel>
              <FormControl>
                <Input type="email" autoComplete="email" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" disabled={request.isPending}>
          {request.isPending ? t('auth.forgot.submitting') : t('auth.forgot.submit')}
        </Button>
        <p className="text-center text-sm">
          <Link href="/login" className="underline underline-offset-4">
            {t('auth.forgot.backToSignIn')}
          </Link>
        </p>
      </form>
    </Form>
  );
}
