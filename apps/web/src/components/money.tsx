'use client';

import { formatMoney } from '@expenses/shared';
import { useLocale } from 'next-intl';

/** An amount for reading, in the user's language, such as `€4.50` or `¥450`. */
export function Money({
  amountMinor,
  currency,
  className,
}: {
  amountMinor: number;
  currency: string;
  className?: string;
}) {
  const locale = useLocale();
  return <span className={className}>{formatMoney({ amountMinor, currency }, locale)}</span>;
}
