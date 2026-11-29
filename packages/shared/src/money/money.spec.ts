import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { CURRENCY_CODES } from './currencies.js';
import { addMoney, compareMoney, formatMoney, parseAmount, toDecimalString } from './money.js';

const usd = (amountMinor: number) => ({ amountMinor, currency: 'USD' });

/** Intl separates parts with non-breaking spaces. */
const plainSpaces = (text: string) => text.replace(/\s/g, ' ');

describe('parseAmount', () => {
  it.each([
    ['4.50', 'USD', 450],
    ['4.5', 'USD', 450],
    ['4', 'USD', 400],
    ['4.', 'USD', 400],
    ['.5', 'USD', 50],
    ['0', 'USD', 0],
    ['0.01', 'USD', 1],
    ['  12.30  ', 'EUR', 1230],
    ['1,234.50', 'USD', 123450],
    ['12,345,678', 'USD', 1234567800],
    ['500', 'JPY', 500],
    ['1.234', 'KWD', 1234],
    ['1.2', 'KWD', 1200],
    // 1.005 * 100 is 100.49999999999999 in floating point.
    ['1.005', 'KWD', 1005],
    ['90071992547409.91', 'USD', Number.MAX_SAFE_INTEGER],
  ])('reads %j %s as %i', (input, currency, amountMinor) => {
    expect(parseAmount(input, currency)).toEqual({ ok: true, amountMinor });
  });

  it.each([
    ['4,50', 450],
    ['1.234,50', 123450],
  ])('reads %j with a comma decimal separator', (input, amountMinor) => {
    expect(parseAmount(input, 'EUR', { decimalSeparator: ',' })).toEqual({ ok: true, amountMinor });
  });

  it.each([
    ['', 'USD', 'empty'],
    ['   ', 'USD', 'empty'],
    ['.', 'USD', 'invalid'],
    ['abc', 'USD', 'invalid'],
    ['-4.50', 'USD', 'invalid'],
    ['+4.50', 'USD', 'invalid'],
    ['1e3', 'USD', 'invalid'],
    ['$4.50', 'USD', 'invalid'],
    ['4.5.0', 'USD', 'invalid'],
    ['4,50', 'USD', 'invalid'],
    ['0,500', 'USD', 'invalid'],
    ['12,34.00', 'USD', 'invalid'],
    ['4.505', 'USD', 'too_many_decimals'],
    ['4.5', 'JPY', 'too_many_decimals'],
    ['1.2345', 'KWD', 'too_many_decimals'],
    ['90071992547409.92', 'USD', 'out_of_range'],
  ])('rejects %j %s as %s', (input, currency, reason) => {
    expect(parseAmount(input, currency)).toEqual({ ok: false, reason });
  });

  it('round-trips every amount through its decimal text', () => {
    fc.assert(
      fc.property(fc.maxSafeNat(), fc.constantFrom(...CURRENCY_CODES), (amountMinor, currency) => {
        const text = toDecimalString({ amountMinor, currency });
        expect(parseAmount(text, currency)).toEqual({ ok: true, amountMinor });
      }),
    );
  });
});

describe('toDecimalString', () => {
  it.each([
    [450, 'USD', '4.50'],
    [5, 'USD', '0.05'],
    [-5, 'USD', '-0.05'],
    [0, 'USD', '0.00'],
    [500, 'JPY', '500'],
    [-500, 'JPY', '-500'],
    [1, 'KWD', '0.001'],
  ])('writes %i %s as %s', (amountMinor, currency, text) => {
    expect(toDecimalString({ amountMinor, currency })).toBe(text);
  });

  it.each([4.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])('rejects %d minor units', (amountMinor) => {
    expect(() => toDecimalString(usd(amountMinor))).toThrow(RangeError);
  });
});

describe('formatMoney', () => {
  it.each([
    [450, 'USD', 'en-US', '$4.50'],
    [450, 'EUR', 'de-DE', '4,50 €'],
    [500, 'JPY', 'en-US', '¥500'],
    [1234, 'KWD', 'en-US', 'KWD 1.234'],
    // CLDR would show HUF without decimals and lose the fillér.
    [450, 'HUF', 'en-US', 'HUF 4.50'],
    [-450, 'USD', 'en-US', '-$4.50'],
    [Number.MAX_SAFE_INTEGER, 'USD', 'en-US', '$90,071,992,547,409.91'],
  ])('formats %i %s in %s', (amountMinor, currency, locale, text) => {
    expect(plainSpaces(formatMoney({ amountMinor, currency }, locale))).toBe(text);
  });
});

describe('addMoney', () => {
  it('adds amounts in the same currency', () => {
    expect(addMoney(usd(10), usd(20))).toEqual(usd(30));
    expect(addMoney(usd(10), usd(-30))).toEqual(usd(-20));
  });

  it('refuses to mix currencies', () => {
    expect(() => addMoney(usd(1), { amountMinor: 1, currency: 'EUR' })).toThrow(RangeError);
  });

  it('refuses non-integers and unsafe sums', () => {
    expect(() => addMoney(usd(0.5), usd(1))).toThrow(RangeError);
    expect(() => addMoney(usd(1), usd(0.5))).toThrow(RangeError);
    expect(() => addMoney(usd(Number.MAX_SAFE_INTEGER), usd(1))).toThrow(RangeError);
  });
});

describe('compareMoney', () => {
  it('orders amounts', () => {
    expect(compareMoney(usd(1), usd(2))).toBe(-1);
    expect(compareMoney(usd(2), usd(1))).toBe(1);
    expect(compareMoney(usd(2), usd(2))).toBe(0);
  });

  it('refuses to mix currencies', () => {
    expect(() => compareMoney(usd(1), { amountMinor: 1, currency: 'JPY' })).toThrow(RangeError);
  });
});
