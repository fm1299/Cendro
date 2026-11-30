import { convertMoney, type FxSource, type Money } from '@expenses/shared';
import { Injectable } from '@nestjs/common';

import { AppError } from '../../common/errors/app-error';

export type Conversion = {
  fxRate: string;
  fxSource: FxSource;
  amountDefaultMinor: number;
  defaultCurrency: string;
};

function invalidRate(message: string): AppError {
  return new AppError('VALIDATION_FAILED', {
    detail: 'One or more fields are invalid.',
    errors: [{ path: 'fxRate', code: 'invalid_fx_rate', message }],
  });
}

@Injectable()
export class FxService {
  /**
   * Converts an amount into the user's default currency (ADR-0007). So far the rate is 1 for that currency
   * and otherwise has to come from the client. The rate table comes later.
   */
  convert(money: Money, defaultCurrency: string, manualRate?: string): Conversion {
    if (money.currency === defaultCurrency) {
      if (manualRate !== undefined) {
        throw invalidRate('Only for an expense in another currency');
      }
      return {
        fxRate: '1',
        fxSource: 'identity',
        amountDefaultMinor: money.amountMinor,
        defaultCurrency,
      };
    }
    if (manualRate === undefined) {
      throw new AppError('FX_RATE_UNAVAILABLE');
    }
    return {
      fxRate: manualRate,
      fxSource: 'manual',
      amountDefaultMinor: convertAt(money, manualRate, defaultCurrency),
      defaultCurrency,
    };
  }
}

function convertAt(money: Money, rate: string, defaultCurrency: string): number {
  try {
    return convertMoney(money, rate, defaultCurrency).amountMinor;
  } catch (error) {
    // The rate was validated, so only the size of the result is left to fail.
    if (error instanceof RangeError) {
      throw invalidRate('The converted amount is too large');
    }
    throw error;
  }
}
