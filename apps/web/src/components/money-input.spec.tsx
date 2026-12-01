// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { MoneyInput, type MoneyInputValue, readMoneyText } from './money-input';

/** The input as a form uses it, with the text it was given kept between keystrokes. */
function Harness({
  currency,
  onChange,
  locale = 'en-US',
}: {
  currency: string;
  onChange: (value: MoneyInputValue) => void;
  locale?: string;
}) {
  const [text, setText] = useState('');
  return (
    <NextIntlClientProvider locale={locale} messages={{}}>
      <MoneyInput
        aria-label="Amount"
        currency={currency}
        value={text}
        onChange={(value) => {
          setText(value.text);
          onChange(value);
        }}
      />
    </NextIntlClientProvider>
  );
}

/** Types into a new input, replacing any from an earlier call in the same test. */
async function typeInto(currency: string, text: string, locale?: string) {
  cleanup();
  const onChange = vi.fn();
  render(<Harness currency={currency} onChange={onChange} {...(locale && { locale })} />);
  await userEvent.type(screen.getByLabelText('Amount'), text);
  return {
    onChange,
    last: () => onChange.mock.lastCall?.[0] as MoneyInputValue,
    input: screen.getByLabelText('Amount'),
  };
}

describe('MoneyInput', () => {
  it('turns 12.3 euros into 1230 minor units', async () => {
    const { last, input } = await typeInto('EUR', '12.3');

    expect(last()).toEqual({ text: '12.3', amountMinor: 1230, error: null });
    expect(input).toHaveAttribute('aria-invalid', 'false');
  });

  it('reads whole amounts and amounts with two decimals', async () => {
    expect((await typeInto('EUR', '12')).last().amountMinor).toBe(1200);
    expect((await typeInto('EUR', '0.05')).last().amountMinor).toBe(5);
    expect((await typeInto('EUR', '1,234.50')).last().amountMinor).toBe(123450);
  });

  it('refuses decimals in a currency that has none', async () => {
    const { last, input } = await typeInto('JPY', '12.5');

    expect(last()).toEqual({ text: '12.5', amountMinor: null, error: 'too_many_decimals' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('takes whole yen', async () => {
    expect((await typeInto('JPY', '450')).last().amountMinor).toBe(450);
  });

  it('takes three decimals in a currency that has three', async () => {
    expect((await typeInto('KWD', '1.234')).last().amountMinor).toBe(1234);
  });

  it('refuses a third decimal in euros rather than rounding it', async () => {
    expect((await typeInto('EUR', '1.005')).last().error).toBe('too_many_decimals');
  });

  it('reports text that is not an amount', async () => {
    expect((await typeInto('EUR', 'abc')).last().error).toBe('invalid');
    expect((await typeInto('EUR', '-5')).last().error).toBe('invalid');
  });

  it('has no error while it is empty, which is for the form to judge', async () => {
    const { last, input } = await typeInto('EUR', '5{Backspace}');

    expect(last()).toEqual({ text: '', amountMinor: null, error: null });
    expect(input).toHaveAttribute('aria-invalid', 'false');
  });

  it('writes the decimal part the way the language does', async () => {
    expect((await typeInto('EUR', '12,5', 'es-ES')).last().amountMinor).toBe(1250);
    expect((await typeInto('EUR', '12.5', 'es-ES')).last().error).toBe('invalid');
  });

  it('shows a decimal keypad on a phone', async () => {
    const { input } = await typeInto('EUR', '1');

    expect(input).toHaveAttribute('inputmode', 'decimal');
  });
});

describe('readMoneyText', () => {
  it('judges the text against the currency it is given', () => {
    expect(readMoneyText('12.50', 'EUR', 'en-US').amountMinor).toBe(1250);
    expect(readMoneyText('12.50', 'JPY', 'en-US').error).toBe('too_many_decimals');
  });

  it('refuses an amount beyond what can be stored exactly', () => {
    expect(readMoneyText('999999999999999999', 'EUR', 'en-US').error).toBe('out_of_range');
  });
});
