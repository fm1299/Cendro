/** A calendar date `"YYYY-MM-DD"` with no time or zone. Sorts correctly as a string. */
export type LocalDate = string;

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

type DateParts = { year: number; month: number; day: number };

const LOCAL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

// All arithmetic uses UTC fields, so the host's time zone and DST rules never apply.
// `setUTCFullYear` is used because `Date.UTC` reads years 0–99 as 1900–1999.
function utcDate(year: number, monthIndex: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  return date;
}

function daysInMonth(year: number, month: number): number {
  return utcDate(year, month, 0).getUTCDate();
}

function readParts(value: string): DateParts | null {
  const match = LOCAL_DATE_PATTERN.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const exists = year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
  return exists ? { year, month, day } : null;
}

function parseParts(value: LocalDate): DateParts {
  const parts = readParts(value);
  if (!parts) {
    throw new RangeError('Expected a calendar date as YYYY-MM-DD');
  }
  return parts;
}

function toLocalDate({ year, month, day }: DateParts): LocalDate {
  // Written as a negation so that NaN from an invalid Date is rejected too.
  if (!(year >= 1 && year <= 9999)) {
    throw new RangeError('Date is outside the supported years 0001–9999');
  }
  const pad = (value: number, length: number) => String(value).padStart(length, '0');
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

function assertWholeNumber(count: number): void {
  if (!Number.isSafeInteger(count)) {
    throw new RangeError('Number of periods must be an integer');
  }
}

/** True for a real calendar date, so "2026-02-30" is false. */
export function isLocalDate(value: string): boolean {
  return readParts(value) !== null;
}

/** True for an IANA zone name this runtime knows. Fixed offsets such as "+05:00" are not names. */
export function isTimeZone(value: string): boolean {
  if (!/^[A-Za-z]/.test(value)) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The calendar date at the instant `now` in an IANA time zone. Throws `RangeError` for an unknown zone. */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): LocalDate {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);

  return toLocalDate({ year: read('year'), month: read('month'), day: read('day') });
}

export function addDays(date: LocalDate, count: number): LocalDate {
  assertWholeNumber(count);
  const { year, month, day } = parseParts(date);
  const result = utcDate(year, month - 1, day + count);
  return toLocalDate({
    year: result.getUTCFullYear(),
    month: result.getUTCMonth() + 1,
    day: result.getUTCDate(),
  });
}

/**
 * Keeps the day of the month, clamped to the target month's last day (Jan 31 + 1 → Feb 28).
 * For a repeating schedule, always add to the anchor date (`anchor + n`), not to the previous result,
 * or the clamped day sticks.
 */
export function addMonths(date: LocalDate, count: number): LocalDate {
  assertWholeNumber(count);
  const { year, month, day } = parseParts(date);
  const monthsSinceYearZero = year * 12 + (month - 1) + count;
  const targetYear = Math.floor(monthsSinceYearZero / 12);
  const targetMonth = monthsSinceYearZero - targetYear * 12 + 1;
  return toLocalDate({
    year: targetYear,
    month: targetMonth,
    day: Math.min(day, daysInMonth(targetYear, targetMonth)),
  });
}

/** Adds `count` periods of the given frequency. Months and years clamp as in {@link addMonths}. */
export function addPeriods(date: LocalDate, frequency: Frequency, count: number): LocalDate {
  switch (frequency) {
    case 'daily':
      return addDays(date, count);
    case 'weekly':
      return addDays(date, count * 7);
    case 'monthly':
      return addMonths(date, count);
    case 'yearly':
      return addMonths(date, count * 12);
  }
}

/** The Monday on or before the date. */
export function startOfWeek(date: LocalDate): LocalDate {
  const { year, month, day } = parseParts(date);
  const daysSinceMonday = (utcDate(year, month - 1, day).getUTCDay() + 6) % 7;
  return addDays(date, -daysSinceMonday);
}

export function startOfMonth(date: LocalDate): LocalDate {
  return toLocalDate({ ...parseParts(date), day: 1 });
}

export function endOfMonth(date: LocalDate): LocalDate {
  const { year, month } = parseParts(date);
  return toLocalDate({ year, month, day: daysInMonth(year, month) });
}
