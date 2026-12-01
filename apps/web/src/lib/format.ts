/**
 * A calendar day for reading, such as `Jun 15, 2026`. A day has no time zone (`occurredOn` is the user's own
 * calendar day), so it is read as UTC and shown as UTC, which keeps it from shifting with the browser's zone.
 */
export function formatLocalDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** A month for reading, such as `June 2026`, from `YYYY-MM`. */
export function formatMonth(month: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
}

/** The character this language puts between the whole and fractional part of a number. */
export function decimalSeparatorFor(locale: string): '.' | ',' {
  const separator = new Intl.NumberFormat(locale).formatToParts(1.1).find(({ type }) => type === 'decimal');
  return separator?.value === ',' ? ',' : '.';
}
