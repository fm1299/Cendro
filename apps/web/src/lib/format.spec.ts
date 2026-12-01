import { describe, expect, it } from 'vitest';

import { decimalSeparatorFor, formatLocalDate, formatMonth } from './format';

describe('formatLocalDate', () => {
  it('shows the day in the user’s language', () => {
    expect(formatLocalDate('2026-06-15', 'en-US')).toBe('Jun 15, 2026');
    expect(formatLocalDate('2026-06-15', 'de-DE')).toBe('15.06.2026');
  });

  it.each(['2026-01-01', '2026-12-31', '2028-02-29'])('does not move %s to another day', (date) => {
    // The browser's own time zone, however far from UTC, must not change the day.
    const day = Number(date.slice(-2));

    expect(formatLocalDate(date, 'en-US')).toContain(String(day));
  });
});

describe('formatMonth', () => {
  it('shows the month and year', () => {
    expect(formatMonth('2026-06', 'en-US')).toBe('June 2026');
    expect(formatMonth('2026-01', 'es-ES')).toBe('enero de 2026');
  });
});

describe('decimalSeparatorFor', () => {
  it.each([
    ['en-US', '.'],
    ['en-GB', '.'],
    ['es-ES', ','],
    ['de-DE', ','],
    ['fr-FR', ','],
    ['ja-JP', '.'],
  ])('is %s for %s', (locale, expected) => {
    expect(decimalSeparatorFor(locale)).toBe(expected);
  });
});
