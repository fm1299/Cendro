// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { Money } from './money';

function show(locale: string, ui: React.ReactNode) {
  render(
    <NextIntlClientProvider locale={locale} messages={{}}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe('Money', () => {
  it('shows the amount in the currency’s own minor units', () => {
    show('en-US', <Money amountMinor={450} currency="EUR" />);

    expect(screen.getByText('€4.50')).toBeInTheDocument();
  });

  it('has no decimals for a currency without a minor unit, and three for one with three', () => {
    show('en-US', <Money amountMinor={450} currency="JPY" />);
    show('en-US', <Money amountMinor={1234} currency="KWD" />);

    expect(screen.getByText('¥450')).toBeInTheDocument();
    expect(screen.getByText('KWD 1.234')).toBeInTheDocument();
  });

  it('follows the user’s language', () => {
    show('de-DE', <Money amountMinor={123456} currency="EUR" />);

    expect(screen.getByText(/1\.234,56\s€/)).toBeInTheDocument();
  });

  it('takes a class name', () => {
    show('en-US', <Money amountMinor={100} currency="USD" className="text-right" />);

    expect(screen.getByText('$1.00')).toHaveClass('text-right');
  });
});
