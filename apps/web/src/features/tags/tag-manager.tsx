'use client';

import { createTagSchema, FIELD_LIMITS, type Tag } from '@expenses/shared';
import { ApiError } from '@expenses/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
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
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/error-message';
import { schemaResolver } from '@/lib/form';
import { EXPENSES_QUERY_KEY } from '@/lib/query-keys';
import { TAGS_QUERY_KEY, useTags } from '@/lib/use-tags';

type Values = { name: string };

const formSchema = createTagSchema.pick({ name: true });

function useNameTaken(form: ReturnType<typeof useForm<Values>>) {
  const t = useTranslations('errors');
  return (error: unknown) => {
    if (error instanceof ApiError && error.code === 'NAME_TAKEN') {
      form.setError('name', { type: error.code, message: t('NAME_TAKEN') });
    }
  };
}

const isNameTaken = (error: unknown) => error instanceof ApiError && error.code === 'NAME_TAKEN';

/** A line for the name of a new tag. */
function AddTagForm() {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [id, setId] = useState(() => uuidv7());
  const form = useForm<Values>({ resolver: schemaResolver(formSchema, t), defaultValues: { name: '' } });
  const showNameTaken = useNameTaken(form);

  const add = useMutation({
    mutationFn: (values: Values) => api.tags.create({ id, ...values }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: TAGS_QUERY_KEY });
      toast.success(t('tags.created'));
      form.reset({ name: '' });
      setId(uuidv7());
    },
    onError: showNameTaken,
  });

  return (
    <Form {...form}>
      <form
        onSubmit={(event) =>
          void form.handleSubmit((values) => {
            add.mutate(values);
          })(event)
        }
        noValidate
        className="grid gap-3"
      >
        <FormError message={add.isError && !isNameTaken(add.error) ? errorMessage(t, add.error) : null} />
        <div className="flex items-start gap-2">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem className="flex-1">
                <FormLabel>{t('tags.newLabel')}</FormLabel>
                <FormControl>
                  <Input maxLength={FIELD_LIMITS.tagName} autoComplete="off" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button type="submit" disabled={add.isPending} className="mt-[1.375rem]">
            <Plus aria-hidden />
            {t('tags.add')}
          </Button>
        </div>
      </form>
    </Form>
  );
}

function RenameTagDialog({ tag }: { tag: Tag }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const form = useForm<Values>({
    resolver: schemaResolver(formSchema, t),
    defaultValues: { name: tag.name },
  });
  const showNameTaken = useNameTaken(form);

  const rename = useMutation({
    mutationFn: (values: Values) => api.tags.update(tag.id, { ...values, expectedVersion: tag.version }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: TAGS_QUERY_KEY });
      toast.success(t('tags.renamed'));
      setOpen(false);
    },
    onError: showNameTaken,
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          form.reset({ name: tag.name });
          rename.reset();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('tags.rename', { name: tag.name })}>
          <Pencil aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t('common.close')}>
        <DialogHeader>
          <DialogTitle>{t('tags.renameTitle')}</DialogTitle>
          <DialogDescription>{t('tags.renameDescription')}</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={(event) =>
              void form.handleSubmit((values) => {
                rename.mutate(values);
              })(event)
            }
            noValidate
            className="grid gap-4"
          >
            <FormError
              message={rename.isError && !isNameTaken(rename.error) ? errorMessage(t, rename.error) : null}
            />
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('tags.nameLabel')}</FormLabel>
                  <FormControl>
                    <Input maxLength={FIELD_LIMITS.tagName} autoComplete="off" {...field} />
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
              <Button type="submit" disabled={rename.isPending}>
                {rename.isPending ? t('common.saving') : t('common.save')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteTagDialog({ tag }: { tag: Tag }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const remove = useMutation({
    mutationFn: () => api.tags.delete(tag.id),
    onSuccess: async () => {
      setOpen(false);
      // Expenses that had the tag no longer list it.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: TAGS_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: EXPENSES_QUERY_KEY }),
      ]);
      toast.success(t('tags.deleted'));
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
        <Button variant="ghost" size="icon" aria-label={t('tags.delete', { name: tag.name })}>
          <Trash2 aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t('common.close')}>
        <DialogHeader>
          <DialogTitle>{t('tags.deleteTitle', { name: tag.name })}</DialogTitle>
          <DialogDescription>{t('tags.deleteDescription')}</DialogDescription>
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
            {remove.isPending ? t('common.deleting') : t('common.delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TagManager() {
  const t = useTranslations();
  const tags = useTags();
  const live = (tags.data ?? []).filter(({ deletedAt }) => deletedAt === null);

  return (
    <section aria-labelledby="tags-heading" className="grid gap-4">
      <h2 id="tags-heading" className="text-xl font-semibold">
        {t('tags.title')}
      </h2>
      <AddTagForm />
      {tags.isPending && <Skeleton className="h-10 w-full" />}
      {tags.isError && (
        <p role="alert" className="text-destructive">
          {errorMessage(t, tags.error)}
        </p>
      )}
      {tags.data &&
        (live.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('tags.empty')}</p>
        ) : (
          <ul className="divide-y rounded-xl border px-4" aria-label={t('tags.title')}>
            {live.map((tag) => (
              <li key={tag.id} className="flex items-center gap-3 py-2" data-testid="tag-row">
                <span className="font-medium">{tag.name}</span>
                <span className="ml-auto flex gap-1">
                  <RenameTagDialog tag={tag} />
                  <DeleteTagDialog tag={tag} />
                </span>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}
