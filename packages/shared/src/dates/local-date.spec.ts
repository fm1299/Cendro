import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

import {
  addDays,
  addMonths,
  addPeriods,
  endOfMonth,
  isLocalDate,
  isTimeZone,
  startOfMonth,
  startOfWeek,
  todayInTimeZone,
} from './local-date.js';

describe('isLocalDate', () => {
  it.each(['2026-01-01', '2026-12-31', '2028-02-29', '2000-02-29', '0001-01-01', '9999-12-31'])(
    'accepts %s',
    (value) => {
      expect(isLocalDate(value)).toBe(true);
    },
  );

  it.each([
    '',
    '2026-1-1',
    '2026-02-29',
    '1900-02-29',
    '2026-04-31',
    '2026-13-01',
    '2026-00-10',
    '2026-01-00',
    '0000-01-01',
    '2026-01-01T00:00:00Z',
    ' 2026-01-01',
  ])('rejects %j', (value) => {
    expect(isLocalDate(value)).toBe(false);
  });
});

describe('isTimeZone', () => {
  it.each(['UTC', 'Europe/London', 'America/Argentina/Buenos_Aires', 'Etc/GMT+5'])('accepts %s', (zone) => {
    expect(isTimeZone(zone)).toBe(true);
  });

  it.each(['', 'Mars/Olympus_Mons', '+05:00', '-0800', 'Europe/London '])('rejects %j', (zone) => {
    expect(isTimeZone(zone)).toBe(false);
  });
});

describe('todayInTimeZone', () => {
  const on = (timeZone: string, instant: string) => todayInTimeZone(timeZone, new Date(instant));

  it('gives different dates in different zones at the same instant', () => {
    expect(on('UTC', '2026-06-15T11:00:00Z')).toBe('2026-06-15');
    expect(on('Pacific/Auckland', '2026-06-15T12:00:00Z')).toBe('2026-06-16');
    expect(on('Pacific/Honolulu', '2026-06-15T09:00:00Z')).toBe('2026-06-14');
    expect(on('Asia/Kathmandu', '2026-06-15T18:15:00Z')).toBe('2026-06-16');
  });

  it.each([
    // New York springs forward on 2026-03-08, so midnight moves from 05:00Z to 04:00Z.
    ['America/New_York', '2026-03-08T04:59:59Z', '2026-03-07'],
    ['America/New_York', '2026-03-08T05:00:00Z', '2026-03-08'],
    ['America/New_York', '2026-03-09T03:59:59Z', '2026-03-08'],
    ['America/New_York', '2026-03-09T04:00:00Z', '2026-03-09'],
    // It falls back on 2026-11-01.
    ['America/New_York', '2026-11-01T03:59:59Z', '2026-10-31'],
    ['America/New_York', '2026-11-01T04:00:00Z', '2026-11-01'],
    ['America/New_York', '2026-11-02T04:59:59Z', '2026-11-01'],
    ['America/New_York', '2026-11-02T05:00:00Z', '2026-11-02'],
    // Santiago changes at midnight: 2026-09-06 00:00 doesn't exist there.
    ['America/Santiago', '2026-09-06T03:59:59Z', '2026-09-05'],
    ['America/Santiago', '2026-09-06T04:00:00Z', '2026-09-06'],
    // and the hour before 2026-04-05 00:00 happens twice.
    ['America/Santiago', '2026-04-05T03:00:00Z', '2026-04-04'],
    ['America/Santiago', '2026-04-05T04:00:00Z', '2026-04-05'],
  ])('handles DST in %s at %s', (timeZone, instant, expected) => {
    expect(on(timeZone, instant)).toBe(expected);
  });

  it('defaults to the current instant', () => {
    vi.useFakeTimers({ now: new Date('2026-05-04T10:00:00Z') });
    try {
      expect(todayInTimeZone('UTC')).toBe('2026-05-04');
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects an unknown zone and an invalid instant', () => {
    expect(() => todayInTimeZone('Mars/Olympus_Mons')).toThrow(RangeError);
    expect(() => todayInTimeZone('UTC', new Date('nonsense'))).toThrow(RangeError);
  });
});

describe('addDays', () => {
  it.each([
    ['2026-01-31', 1, '2026-02-01'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2026-01-01', -1, '2025-12-31'],
    ['2028-02-28', 1, '2028-02-29'],
    ['0099-12-31', 1, '0100-01-01'],
  ])('%s + %i = %s', (date, count, expected) => {
    expect(addDays(date, count)).toBe(expected);
  });

  it.each(['America/Santiago', 'Pacific/Apia', 'Europe/London'])(
    'is unaffected by the host time zone %s',
    (timeZone) => {
      vi.stubEnv('TZ', timeZone);

      expect(addDays('2026-09-05', 1)).toBe('2026-09-06');
      expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
      expect(addDays('2011-12-29', 1)).toBe('2011-12-30');
      expect(startOfWeek('2026-09-06')).toBe('2026-08-31');
    },
  );

  it('can be reversed', () => {
    fc.assert(
      fc.property(fc.integer({ min: -100_000, max: 100_000 }), (count) => {
        expect(addDays(addDays('2026-06-15', count), -count)).toBe('2026-06-15');
      }),
    );
  });

  it('rejects bad input and results outside the supported years', () => {
    expect(() => addDays('2026-02-30', 1)).toThrow(RangeError);
    expect(() => addDays('2026-01-01', 1.5)).toThrow(RangeError);
    expect(() => addDays('9999-12-31', 1)).toThrow(RangeError);
    expect(() => addDays('0001-01-01', -1)).toThrow(RangeError);
  });
});

describe('addMonths', () => {
  it.each([
    ['2026-01-31', 1, '2026-02-28'],
    ['2028-01-31', 1, '2028-02-29'],
    ['2026-01-31', 2, '2026-03-31'],
    ['2026-01-31', 3, '2026-04-30'],
    ['2026-11-15', 2, '2027-01-15'],
    ['2026-01-15', -1, '2025-12-15'],
    ['2026-03-31', -13, '2025-02-28'],
  ])('%s + %i months = %s', (date, count, expected) => {
    expect(addMonths(date, count)).toBe(expected);
  });

  it('rejects a fractional count', () => {
    expect(() => addMonths('2026-01-01', 0.5)).toThrow(RangeError);
  });
});

describe('addPeriods', () => {
  it.each([
    ['2026-01-31', 'daily', 3, '2026-02-03'],
    ['2026-01-31', 'weekly', 2, '2026-02-14'],
    ['2026-01-31', 'monthly', 1, '2026-02-28'],
    ['2028-02-29', 'yearly', 1, '2029-02-28'],
    ['2028-02-29', 'yearly', 4, '2032-02-29'],
  ] as const)('%s + %s × %i = %s', (date, frequency, count, expected) => {
    expect(addPeriods(date, frequency, count)).toBe(expected);
  });
});

describe('startOfWeek', () => {
  it.each([
    ['2026-06-15', '2026-06-15'], // Monday
    ['2026-06-18', '2026-06-15'],
    ['2026-06-21', '2026-06-15'], // Sunday
    ['2026-01-01', '2025-12-29'],
  ])('puts %s in the week of %s', (date, monday) => {
    expect(startOfWeek(date)).toBe(monday);
  });

  it('is always a Monday at most six days earlier', () => {
    fc.assert(
      fc.property(fc.integer({ min: -100_000, max: 100_000 }), (offset) => {
        const date = addDays('2026-06-15', offset);
        const monday = startOfWeek(date);

        expect(new Date(`${monday}T00:00:00Z`).getUTCDay()).toBe(1);
        expect(monday <= date).toBe(true);
        expect(addDays(monday, 6) >= date).toBe(true);
      }),
    );
  });
});

describe('month boundaries', () => {
  it.each([
    ['2026-02-14', '2026-02-01', '2026-02-28'],
    ['2028-02-01', '2028-02-01', '2028-02-29'],
    ['2026-04-30', '2026-04-01', '2026-04-30'],
    ['2026-12-31', '2026-12-01', '2026-12-31'],
  ])('bounds the month of %s', (date, first, last) => {
    expect(startOfMonth(date)).toBe(first);
    expect(endOfMonth(date)).toBe(last);
  });
});
