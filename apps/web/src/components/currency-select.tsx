'use client';

import { CURRENCY_CODES } from '@expenses/shared';
import type * as React from 'react';

import { Select } from '@/components/ui/select';
import { useHydrated } from '@/lib/use-hydrated';

function currencyNames(): Intl.DisplayNames | null {
  try {
    return new Intl.DisplayNames('en', { type: 'currency' });
  } catch {
    return null;
  }
}

/**
 * Every supported currency, each as its code and name. The names come from the browser, which can word them
 * differently from the server, so until the page is in the browser only the chosen code is listed.
 */
export function CurrencySelect({
  value,
  ...props
}: Omit<React.ComponentProps<'select'>, 'children' | 'value'> & { value: string }) {
  const hydrated = useHydrated();
  const names = hydrated ? currencyNames() : null;
  return (
    <Select value={value} {...props}>
      {(hydrated ? CURRENCY_CODES : [value]).map((code) => (
        <option key={code} value={code}>
          {code}
          {names ? ` · ${names.of(code) ?? code}` : ''}
        </option>
      ))}
    </Select>
  );
}
