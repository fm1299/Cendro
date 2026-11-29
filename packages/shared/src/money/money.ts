import { currencyExponent } from './currencies.js';

/** An integer number of minor units (cents, fils, …) in an ISO 4217 currency. */
export type Money = {
  amountMinor: number;
  currency: string;
};

export type DecimalSeparator = '.' | ',';

export type ParseAmountError = 'empty' | 'invalid' | 'too_many_decimals' | 'out_of_range';

export type ParseAmountResult = { ok: true; amountMinor: number } | { ok: false; reason: ParseAmountError };

export function assertMinorUnits(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new RangeError('Amount in minor units must be a safe integer');
  }
}

/**
 * Parses what a user typed into minor units without going through a float.
 *
 * The other separator is accepted for digit grouping, but only in groups of three: with the default `.`,
 * "1,234.50" is valid and "4,50" is rejected rather than read as 450. Signs are rejected, and extra
 * decimals are reported instead of rounded.
 */
export function parseAmount(
  input: string,
  currency: string,
  { decimalSeparator = '.' }: { decimalSeparator?: DecimalSeparator } = {},
): ParseAmountResult {
  const exponent = currencyExponent(currency);
  const text = input.trim();
  if (text === '') {
    return { ok: false, reason: 'empty' };
  }

  const groupSeparator = decimalSeparator === '.' ? ',' : '.';
  const pattern = new RegExp(
    `^([1-9]\\d{0,2}(?:\\${groupSeparator}\\d{3})+|\\d*)(?:\\${decimalSeparator}(\\d*))?$`,
  );
  const match = pattern.exec(text);
  const integer = match?.[1]?.replaceAll(groupSeparator, '') ?? '';
  const fraction = match?.[2] ?? '';
  if (!match || integer + fraction === '') {
    return { ok: false, reason: 'invalid' };
  }
  if (fraction.length > exponent) {
    return { ok: false, reason: 'too_many_decimals' };
  }

  const amount = BigInt(integer + fraction.padEnd(exponent, '0'));
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) {
    return { ok: false, reason: 'out_of_range' };
  }
  return { ok: true, amountMinor: Number(amount) };
}

/** Plain decimal text with a `.` separator and no grouping, e.g. 450 USD → "4.50". */
export function toDecimalString({ amountMinor, currency }: Money): string {
  assertMinorUnits(amountMinor);
  const exponent = currencyExponent(currency);
  const sign = amountMinor < 0 ? '-' : '';
  const digits = String(Math.abs(amountMinor)).padStart(exponent + 1, '0');
  if (exponent === 0) {
    return sign + digits;
  }
  return `${sign}${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`;
}

/** Localised currency text for display. */
export function formatMoney(money: Money, locale: string): string {
  const exponent = currencyExponent(money.currency);
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: money.currency,
    // Intl takes its digit counts from CLDR, which differs from ISO 4217 for some currencies (e.g. HUF).
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  });
  // A decimal string is formatted exactly where Intl supports it, so no division happens here.
  return formatter.format(toDecimalString(money) as `${number}`);
}

function assertComparable(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new RangeError('Cannot combine amounts in different currencies');
  }
  assertMinorUnits(a.amountMinor);
  assertMinorUnits(b.amountMinor);
}

export function addMoney(a: Money, b: Money): Money {
  assertComparable(a, b);
  const amountMinor = a.amountMinor + b.amountMinor;
  assertMinorUnits(amountMinor);
  return { amountMinor, currency: a.currency };
}

/** Sort-style comparison: -1 when `a` is smaller, 1 when it is larger, 0 when equal. */
export function compareMoney(a: Money, b: Money): -1 | 0 | 1 {
  assertComparable(a, b);
  if (a.amountMinor === b.amountMinor) {
    return 0;
  }
  return a.amountMinor < b.amountMinor ? -1 : 1;
}
