import { describe, expect, it } from 'vitest';

import { CURRENCY_CODES, currencyExponent, isCurrencyCode } from './currencies.js';

describe('currencyExponent', () => {
  it.each([
    ['JPY', 0],
    ['KRW', 0],
    ['EUR', 2],
    ['USD', 2],
    ['HUF', 2],
    ['KWD', 3],
    ['BHD', 3],
  ])('knows %s has %i decimals', (code, exponent) => {
    expect(currencyExponent(code)).toBe(exponent);
  });

  it.each(['XXX', 'XAU', 'usd', 'US', '', 'toString'])('rejects %j', (code) => {
    expect(isCurrencyCode(code)).toBe(false);
    expect(() => currencyExponent(code)).toThrow(RangeError);
  });
});

describe('CURRENCY_CODES', () => {
  it('lists each supported code once', () => {
    expect(CURRENCY_CODES).toHaveLength(155);
    expect(new Set(CURRENCY_CODES).size).toBe(155);
    expect(CURRENCY_CODES.every((code) => /^[A-Z]{3}$/.test(code))).toBe(true);
  });
});
