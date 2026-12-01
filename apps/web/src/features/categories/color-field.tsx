'use client';

import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';

/** The colours of the default categories, which go well together. */
export const PRESET_COLORS = [
  '#16A34A',
  '#EA580C',
  '#2563EB',
  '#7C3AED',
  '#CA8A04',
  '#DC2626',
  '#DB2777',
  '#0891B2',
  '#0D9488',
  '#64748B',
] as const;

type Props = { value: string; onChange: (color: string) => void };

/** Chooses a colour from a few that suit, or any other with the browser's own picker. */
export function ColorField({ value, onChange }: Props) {
  const t = useTranslations('categories.form');
  const selected = value.toUpperCase();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label={t('presets')} className="flex flex-wrap gap-2">
        {PRESET_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={selected === color}
            aria-label={color}
            onClick={() => {
              onChange(color);
            }}
            style={{ backgroundColor: color }}
            className={cn(
              'flex size-7 items-center justify-center rounded-full border text-white outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
              selected === color && 'ring-2 ring-foreground ring-offset-2 ring-offset-background',
            )}
          >
            {selected === color && <Check className="size-4" aria-hidden />}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <span>{t('custom')}</span>
        <input
          type="color"
          value={value}
          onChange={(event) => {
            onChange(event.target.value.toUpperCase());
          }}
          className="size-8 cursor-pointer rounded border bg-transparent p-0.5"
        />
      </label>
    </div>
  );
}
