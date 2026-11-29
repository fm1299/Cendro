import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { convertMoney, isFxRate } from './convert.js';
import { CURRENCY_CODES, currencyExponent } from './currencies.js';

const convert = (amountMinor: number, currency: string, rate: string, target: string) =>
  convertMoney({ amountMinor, currency }, rate, target).amountMinor;

describe('convertMoney', () => {
  it.each([
    // amount, from, rate, to, expected
    [1000, 'USD', '0.9', 'EUR', 900],
    [1000, 'USD', '149.5', 'JPY', 1495],
    [1495, 'JPY', '0.0067', 'USD', 1002],
    [1000, 'KWD', '3.25', 'USD', 325],
    [325, 'USD', '0.3077', 'KWD', 1000],
    [500, 'JPY', '0.002', 'KWD', 1000],
    [1234, 'EUR', '1', 'EUR', 1234],
    [10_000_000_000, 'USD', '0.0000000001', 'USD', 1],
    [1, 'USD', '9999999999.9999999999', 'USD', 10_000_000_000],
  ])('converts %i %s at %s into %s', (amount, from, rate, to, expected) => {
    expect(convertMoney({ amountMinor: amount, currency: from }, rate, to)).toEqual({
      amountMinor: expected,
      currency: to,
    });
  });

  it.each([
    [5, '0.5', 2], // 2.5 → even 2
    [7, '0.5', 4], // 3.5 → even 4
    [1, '0.5', 0],
    [3, '0.5', 2],
    [-5, '0.5', -2],
    [-7, '0.5', -4],
    [-1, '0.5', 0],
    [5, '0.5000000001', 3], // just above the tie
    [5, '0.4999999999', 2], // just below the tie
    [100, '1.005', 100], // 100.5 exactly, where floating point sees 100.49999…
    [300, '1.005', 302], // 301.5 exactly
  ])('rounds %i × %s half to even', (amount, rate, expected) => {
    expect(convert(amount, 'USD', rate, 'USD')).toBe(expected);
  });

  it('rounds ties introduced by a smaller exponent', () => {
    expect(convert(250, 'USD', '1', 'JPY')).toBe(2);
    expect(convert(350, 'USD', '1', 'JPY')).toBe(4);
  });

  it('rejects a bad rate, currency or amount', () => {
    expect(() => convert(1, 'USD', '0', 'EUR')).toThrow(RangeError);
    expect(() => convert(1, 'USD', '1', 'XXX')).toThrow(RangeError);
    expect(() => convert(1, 'XXX', '1', 'USD')).toThrow(RangeError);
    expect(() => convert(1.5, 'USD', '1', 'EUR')).toThrow(RangeError);
  });

  it('rejects a result beyond the safe integer range', () => {
    expect(() => convert(Number.MAX_SAFE_INTEGER, 'USD', '2', 'USD')).toThrow(RangeError);
  });
});

describe('isFxRate', () => {
  it.each(['1', '0.9', '149.5', '0.0000000001', '9999999999.9999999999'])('accepts %s', (rate) => {
    expect(isFxRate(rate)).toBe(true);
  });

  it.each(['', '0', '0.0', '-1', '+1', '1.', '.5', '1,5', '1e5', 'NaN', '0.00000000001', '10000000000'])(
    'rejects %j',
    (rate) => {
      expect(isFxRate(rate)).toBe(false);
    },
  );
});

describe('convertMoney properties', () => {
  // Bounded so that no result leaves the safe integer range.
  const amount = fc.integer({ min: -1_000_000_000, max: 1_000_000_000 });
  const scaledRate = fc.bigInt({ min: 1n, max: 10_000_000_000_000n });
  const currency = fc.constantFrom(...CURRENCY_CODES);

  const rateText = (scaled: bigint) => {
    const digits = scaled.toString().padStart(11, '0');
    return `${digits.slice(0, -10)}.${digits.slice(-10)}`;
  };
  const pow10 = (exponent: number) => BigInt(`1${'0'.repeat(exponent)}`);
  const abs = (value: bigint) => (value < 0n ? -value : value);

  it('is within half a minor unit of the exact value, and even on ties', () => {
    fc.assert(
      fc.property(amount, scaledRate, currency, currency, (amountMinor, scaled, from, to) => {
        const result = BigInt(convert(amountMinor, from, rateText(scaled), to));
        // exact = numerator / denominator
        const numerator = BigInt(amountMinor) * scaled * pow10(currencyExponent(to));
        const denominator = pow10(10 + currencyExponent(from));
        const twiceError = abs(result * denominator - numerator) * 2n;

        expect(twiceError <= denominator).toBe(true);
        if (twiceError === denominator) {
          expect(result % 2n).toBe(0n);
        }
      }),
      { numRuns: 500 },
    );
  });

  it('rounds exact ties to even', () => {
    fc.assert(
      fc.property(amount, (half) => {
        const odd = half * 2 + 1;
        const result = convert(odd, 'USD', '0.5', 'USD');

        expect(Math.abs(result % 2)).toBe(0);
        expect(Math.abs(result * 2 - odd)).toBe(1);
      }),
    );
  });

  it('leaves an amount unchanged at the identity rate', () => {
    fc.assert(
      fc.property(fc.maxSafeInteger(), currency, (amountMinor, code) => {
        expect(convert(amountMinor, code, '1', code)).toBe(amountMinor);
      }),
    );
  });

  it('is symmetric around zero and never decreases as the amount grows', () => {
    fc.assert(
      fc.property(amount, amount, scaledRate, currency, currency, (a, b, scaled, from, to) => {
        const rate = rateText(scaled);
        const [low, high] = a < b ? [a, b] : [b, a];

        expect(convert(low, from, rate, to)).toBeLessThanOrEqual(convert(high, from, rate, to));
        expect(convert(-a, from, rate, to) + convert(a, from, rate, to)).toBe(0);
      }),
    );
  });
});
