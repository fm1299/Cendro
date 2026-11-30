import { describe, expect, it } from 'vitest';

import { FxService } from './fx.service';

const fx = new FxService();
const usd = { amountMinor: 450, currency: 'USD' };

describe('FxService', () => {
  it('keeps an amount in the default currency as it is', () => {
    expect(fx.convert(usd, 'USD')).toEqual({
      fxRate: '1',
      fxSource: 'identity',
      amountDefaultMinor: 450,
      defaultCurrency: 'USD',
    });
  });

  it('converts at the rate the client gives, between exponents', () => {
    expect(fx.convert(usd, 'PEN', '3.75')).toMatchObject({ fxSource: 'manual', amountDefaultMinor: 1688 });
    expect(fx.convert({ amountMinor: 1000, currency: 'JPY' }, 'USD', '0.0067')).toMatchObject({
      amountDefaultMinor: 670,
    });
  });

  it('has no rate of its own yet', () => {
    expect(() => fx.convert(usd, 'PEN')).toThrow(
      expect.objectContaining({ code: 'FX_RATE_UNAVAILABLE' }) as Error,
    );
  });

  it.each([
    ['a rate for the default currency', usd, 'USD', '1'],
    ['a result too large to hold', { amountMinor: Number.MAX_SAFE_INTEGER, currency: 'USD' }, 'PEN', '2'],
  ])('rejects %s', (_name, money, defaultCurrency, rate) => {
    expect(() => fx.convert(money, defaultCurrency, rate)).toThrow(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }) as Error,
    );
  });
});
