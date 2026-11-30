/** Building blocks for the other contracts (ARCHITECTURE §5.1). */
import { z } from 'zod';

import { isLocalDate, isTimeZone } from '../dates/index.js';
import { FIELD_LIMITS, PAGINATION } from '../limits.js';
import { isCurrencyCode, isFxRate, type Money } from '../money/index.js';

/** Lowercased, so that comparing ids as text agrees with the database. */
export const uuidSchema = z.uuid().toLowerCase();

/** A string that can be stored: PostgreSQL text can't hold the NUL character. */
export function textSchema() {
  return z.string().refine((value) => !value.includes('\0'), 'Must not contain the NUL character');
}

export const localDateSchema = z
  .string()
  .refine(isLocalDate, 'Must be a calendar date as YYYY-MM-DD')
  .meta({ format: 'date' });

export const yearMonthSchema = z
  .string()
  .regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/, 'Must be a month as YYYY-MM');

/** ISO-8601 in UTC, ending in `Z`. */
export const timestampSchema = z.iso.datetime();

export const currencySchema = z.string().refine(isCurrencyCode, 'Must be an ISO 4217 currency code');

export const amountMinorSchema = z.int().positive();

export const moneySchema = z.object({
  amountMinor: amountMinorSchema,
  currency: currencySchema,
}) satisfies z.ZodType<Money>;

export const fxRateSchema = z.string().refine(isFxRate, 'Must be a positive decimal string');

export const timeZoneSchema = z.string().refine(isTimeZone, 'Must be an IANA time zone name');

function isLocale(value: string): boolean {
  try {
    return Intl.getCanonicalLocales(value).length === 1;
  } catch {
    return false;
  }
}

export const localeSchema = z.string().refine(isLocale, 'Must be a BCP 47 locale');

export const emailSchema = z.string().trim().pipe(z.email());

export const passwordSchema = z.string().min(FIELD_LIMITS.passwordMin).max(FIELD_LIMITS.passwordMax);

/** A password being checked rather than chosen: no minimum, so a wrong one fails as bad credentials. */
export const currentPasswordSchema = z.string().min(1).max(FIELD_LIMITS.passwordMax);

/** The server's per-user sync version of a record. */
export const versionSchema = z.int().nonnegative();

/** A required name, stored without surrounding spaces. */
export function nameSchema(maxLength: number) {
  return textSchema().trim().min(1).max(maxLength);
}

/** Free text that can be cleared. Blank input is stored as `null`. */
export function optionalTextSchema(maxLength: number) {
  return textSchema()
    .trim()
    .max(maxLength)
    .transform((value) => (value === '' ? null : value))
    .nullable();
}

/**
 * An integer in a query string. Only plain digits are converted, so `?maxAmount=` is rejected instead of
 * being read as 0. Numbers pass through for typed clients.
 */
export function queryIntSchema(min: number, max: number = Number.MAX_SAFE_INTEGER) {
  return z.preprocess(
    (value) => (typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value),
    z.int().min(min).max(max),
  );
}

/** A query parameter that may repeat. A single occurrence arrives as a string. */
export function queryArraySchema<T extends z.ZodType>(item: T) {
  return z.preprocess((value) => (typeof value === 'string' ? [value] : value), z.array(item));
}

export const cursorQuerySchema = z.object({
  limit: queryIntSchema(1, PAGINATION.maxLimit).default(PAGINATION.defaultLimit),
  /** Opaque base64url text taken from `nextCursor`. */
  cursor: z.base64url().min(1).optional(),
});

export function pageSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    nextCursor: z.string().nullable(),
  });
}

export type CursorQuery = z.infer<typeof cursorQuerySchema>;
export type Page<T> = { items: T[]; nextCursor: string | null };
