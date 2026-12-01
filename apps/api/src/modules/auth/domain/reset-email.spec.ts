import { describe, expect, it } from 'vitest';

import { buildResetEmail, resetLink } from './reset-email';

describe('resetLink', () => {
  it('points at the reset page of the web app, with the token after a #', () => {
    expect(resetLink('https://app.example.com', 'abc-DEF_123')).toBe(
      'https://app.example.com/reset-password#token=abc-DEF_123',
    );
  });

  it('uses only the origin of the address it is given', () => {
    expect(resetLink('https://app.example.com/some/page?x=1', 't')).toBe(
      'https://app.example.com/reset-password#token=t',
    );
    expect(resetLink('http://localhost:3000/', 't')).toBe('http://localhost:3000/reset-password#token=t');
  });

  it('keeps anything odd in the token from changing the link', () => {
    expect(resetLink('https://app.example.com', 'a b&c#d')).toBe(
      'https://app.example.com/reset-password#token=a%20b%26c%23d',
    );
  });
});

describe('buildResetEmail', () => {
  const link = 'https://app.example.com/reset-password#token=abc';

  it('has the link, how long it works, and what to do when it was not asked for', () => {
    const { subject, text, html } = buildResetEmail(link, 60);

    expect(subject).toBe('Reset your password');
    expect(text).toContain(link);
    expect(text).toContain('works once, for 1 hour');
    expect(text).toContain('If it was not you');
    expect(html).toContain(`<a href="${link}">`);
    expect(html).toContain('works once, for 1 hour');
  });

  it('says minutes when the time is not a whole number of hours, and hours in the plural', () => {
    expect(buildResetEmail(link, 30).text).toContain('for 30 minutes');
    expect(buildResetEmail(link, 120).text).toContain('for 2 hours');
  });

  it('does not let a link with markup in it break out of the HTML', () => {
    const { html } = buildResetEmail('https://x.example/"><script>alert(1)</script>', 60);

    expect(html).not.toContain('<script>');
    expect(html).toContain('&quot;&gt;&lt;script&gt;');
  });

  it('has no markup in the plain text', () => {
    expect(buildResetEmail(link, 60).text).not.toContain('<');
  });
});
