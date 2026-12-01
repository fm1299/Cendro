'use client';

import { type Category, createCategorySchema, FIELD_LIMITS } from '@expenses/shared';
import { ApiError } from '@expenses/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { v7 as uuidv7 } from 'uuid';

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
import { CATEGORIES_QUERY_KEY } from '@/lib/use-categories';
import { cn } from '@/lib/utils';

import { ColorField } from './color-field';

type Values = { name: string; color: string };

/** Offered first, so that choosing a colour is a click. Any other can be picked. */
const DEFAULT_COLOR = '#2563EB';

const formSchema = createCategorySchema.pick({ name: true, color: true });

type Props = {
  /** The category to rename or recolour. Without one, the form makes a new category. */
  category?: Category;
  /** What opens the dialog. */
  children: React.ReactNode;
};

/** A dialog for making a category, or changing one's name and colour. */
export function CategoryFormDialog({ category, children }: Props) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  // One id for each time the dialog opens, so that sending the same new category twice makes one.
  const [newId, setNewId] = useState(() => uuidv7());

  const form = useForm<Values>({
    resolver: schemaResolver(formSchema, t),
    defaultValues: { name: category?.name ?? '', color: category?.color ?? DEFAULT_COLOR },
  });

  const save = useMutation({
    mutationFn: (values: Values) =>
      category
        ? api.categories.update(category.id, { ...values, expectedVersion: category.version })
        : api.categories.create({ id: newId, ...values }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: CATEGORIES_QUERY_KEY });
      toast.success(t(category ? 'categories.saved' : 'categories.created'));
      setOpen(false);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'NAME_TAKEN') {
        form.setError('name', { type: error.code, message: t('errors.NAME_TAKEN') });
      }
    },
  });

  const reset = () => {
    form.reset({ name: category?.name ?? '', color: category?.color ?? DEFAULT_COLOR });
    save.reset();
    setNewId(uuidv7());
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          reset();
        }
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent closeLabel={t('common.close')}>
        <DialogHeader>
          <DialogTitle>{t(category ? 'categories.form.editTitle' : 'categories.form.newTitle')}</DialogTitle>
          <DialogDescription>{t('categories.form.description')}</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={(event) =>
              void form.handleSubmit((values) => {
                save.mutate(values);
              })(event)
            }
            noValidate
            className="grid gap-4"
          >
            <FormError
              message={
                save.isError && !(save.error instanceof ApiError && save.error.code === 'NAME_TAKEN')
                  ? errorMessage(t, save.error)
                  : null
              }
            />
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('categories.form.name')}</FormLabel>
                  <FormControl>
                    <Input maxLength={FIELD_LIMITS.categoryName} autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="color"
              render={({ field }) => (
                <FormItem className={cn('gap-3')}>
                  <FormLabel>{t('categories.form.color')}</FormLabel>
                  <ColorField value={field.value} onChange={field.onChange} />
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
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? t('common.saving') : t('common.save')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
