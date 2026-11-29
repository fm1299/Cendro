import { currencyExponent } from './currencies.js';
import { assertMinorUnits, type Money } from './money.js';

/** Matches `numeric(20,10)`: up to 10 integer digits and 10 decimals. */
const RATE_SCALE_DIGITS = 10;
const RATE_PATTERN = /^(\d{1,10})(?:\.(\d{1,10}))?$/;

// Built from text because some Babel presets rewrite `**` to `Math.pow`, which throws on BigInt.
function powerOfTen(exponent: number): bigint {
  return BigInt(`1${'0'.repeat(exponent)}`);
}

/** The rate as an integer scaled by 10^10, or null when it isn't a positive decimal string. */
function scaleRate(rate: string): bigint | null {
  const match = RATE_PATTERN.exec(rate);
  if (!match) {
    return null;
  }
  const [, integer = '', fraction = ''] = match;
  const scaled = BigInt(integer + fraction.padEnd(RATE_SCALE_DIGITS, '0'));
  return scaled > 0n ? scaled : null;
}

export function isFxRate(rate: string): boolean {
  return scaleRate(rate) !== null;
}

/** Integer division rounding to the nearest value, with ties going to the even one. */
function divideHalfEven(numerator: bigint, denominator: bigint): bigint {
  const magnitude = numerator < 0n ? -numerator : numerator;
  let quotient = magnitude / denominator;
  const twiceRemainder = (magnitude % denominator) * 2n;
  if (twiceRemainder > denominator || (twiceRemainder === denominator && quotient % 2n === 1n)) {
    quotient += 1n;
  }
  return numerator < 0n ? -quotient : quotient;
}

/**
 * Converts between currencies, where `rate` is the number of target major units per source major unit:
 * `roundHalfEven(amountMinor × rate × 10^(exp(target) − exp(source)))`.
 */
export function convertMoney(money: Money, rate: string, targetCurrency: string): Money {
  assertMinorUnits(money.amountMinor);
  const scaledRate = scaleRate(rate);
  if (scaledRate === null) {
    throw new RangeError('FX rate must be a positive decimal string within numeric(20,10)');
  }

  const shift = currencyExponent(targetCurrency) - currencyExponent(money.currency);
  const numerator = BigInt(money.amountMinor) * scaledRate * powerOfTen(Math.max(shift, 0));
  const denominator = powerOfTen(RATE_SCALE_DIGITS + Math.max(-shift, 0));
  const amountMinor = Number(divideHalfEven(numerator, denominator));
  assertMinorUnits(amountMinor);

  return { amountMinor, currency: targetCurrency };
}
