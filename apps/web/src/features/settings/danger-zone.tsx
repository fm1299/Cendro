'use client';

import { type DeleteAccount, deleteAccountSchema } from '@expenses/shared';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { FormError } from '@/components/form-error';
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
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { schemaResolver } from '@/lib/form';

/** Deleting the account, which asks for the password again, since nothing can bring it back. */
export function DangerZone() {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const form = useForm<DeleteAccount>({
    resolver: schemaResolver(deleteAccountSchema, t),
    defaultValues: { password: '' },
  });

  const remove = useMutation({
    mutationFn: async (values: DeleteAccount) => {
      await api.me.delete(values);
      // The account is gone, and with it the sessions. This clears the cookies that still point at them.
      await api.session.logout().catch(() => undefined);
    },
    onSuccess: () => {
      window.location.assign('/login');
    },
  });

  return (
    <section
      aria-labelledby="danger-heading"
      className="grid max-w-xl gap-3 rounded-xl border border-destructive/50 p-5"
    >
      <h2 id="danger-heading" className="text-xl font-semibold text-destructive">
        {t('settings.danger.title')}
      </h2>
      <p className="text-sm text-muted-foreground">{t('settings.danger.description')}</p>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) {
            form.reset({ password: '' });
            remove.reset();
          }
        }}
      >
        <DialogTrigger asChild>
          <Button variant="destructive" className="justify-self-start">
            {t('settings.danger.delete')}
          </Button>
        </DialogTrigger>
        <DialogContent closeLabel={t('common.close')}>
          <DialogHeader>
            <DialogTitle>{t('settings.danger.confirmTitle')}</DialogTitle>
            <DialogDescription>{t('settings.danger.confirmDescription')}</DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form
              onSubmit={(event) =>
                void form.handleSubmit((values) => {
                  remove.mutate(values);
                })(event)
              }
              noValidate
              className="grid gap-4"
            >
              <FormError message={remove.isError ? errorMessage(t, remove.error) : null} />
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.danger.password')}</FormLabel>
                    <FormControl>
                      <Input type="password" autoComplete="current-password" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setOpen(false);
                  }}
                >
                  {t('common.cancel')}
                </Button>
                <Button type="submit" variant="destructive" disabled={remove.isPending}>
                  {remove.isPending ? t('common.deleting') : t('settings.danger.confirm')}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
