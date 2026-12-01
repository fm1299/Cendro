'use client';

import { type ParseAmountError, parseAmount } from '@expenses/shared';
import { useLocale } from 'next-intl';
import type * as React from 'react';

import { Input } from '@/components/ui/input';
import { decimalSeparatorFor } from '@/lib/format';

export type MoneyInputValue = {
  /** What was typed. */
  text: string;
  /** The amount in the currency's minor units, or null while the text is empty or can't be one. */
  amountMinor: number | null;
  /** Why the text can't be an amount. Empty text has no error: whether it is required is the form's to say. */
  error: ParseAmountError | null;
};

/** Reads typed text as an amount in `currency`, the way the user's language writes numbers. */
export function readMoneyText(text: string, currency: string, locale: string): MoneyInputValue {
  if (text.trim() === '') {
    return { text, amountMinor: null, error: null };
  }
  const result = parseAmount(text, currency, { decimalSeparator: decimalSeparatorFor(locale) });
  return result.ok
    ? { text, amountMinor: result.amountMinor, error: null }
    : { text, amountMinor: null, error: result.reason };
}

type Props = Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'type'> & {
  currency: string;
  /** The text in the field. */
  value: string;
  /** Called as the user types, with the text and what it comes to. */
  onChange: (value: MoneyInputValue) => void;
};

/**
 * A field for an amount of money. The text is turned into minor units without going through a float, so
 * `12.3` in euros is 1230, and a currency without a minor unit takes no decimals.
 */
export function MoneyInput({ currency, value, onChange, 'aria-invalid': ariaInvalid, ...props }: Props) {
  const locale = useLocale();
  const { error } = readMoneyText(value, currency, locale);

  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={value}
      aria-invalid={ariaInvalid ?? error !== null}
      onChange={(event) => {
        onChange(readMoneyText(event.target.value, currency, locale));
      }}
    />
  );
}
