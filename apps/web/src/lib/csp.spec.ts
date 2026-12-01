import { describe, expect, it } from 'vitest';

import { contentSecurityPolicy } from './csp';

const directives = (policy: string) => new Map(policy.split('; ').map((part) => [part.split(' ')[0], part]));

describe('contentSecurityPolicy', () => {
  it('lets scripts run only with the request’s nonce', () => {
    const policy = directives(contentSecurityPolicy('abc123', { development: false }));

    expect(policy.get('script-src')).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(policy.get('script-src')).not.toContain('unsafe-inline');
    expect(policy.get('script-src')).not.toContain('unsafe-eval');
  });

  it('allows eval in development only', () => {
    const policy = directives(contentSecurityPolicy('abc123', { development: true }));

    expect(policy.get('script-src')).toContain("'unsafe-eval'");
  });

  it('forbids framing, plugins, other base URLs and posting forms elsewhere', () => {
    const policy = directives(contentSecurityPolicy('n', { development: false }));

    expect(policy.get('frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(policy.get('object-src')).toBe("object-src 'none'");
    expect(policy.get('base-uri')).toBe("base-uri 'self'");
    expect(policy.get('form-action')).toBe("form-action 'self'");
    expect(policy.get('connect-src')).toBe("connect-src 'self'");
  });
});
