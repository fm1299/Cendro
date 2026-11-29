import { describe, expect, it } from 'vitest';

import { healthSchema } from './health.js';

describe('healthSchema', () => {
  it('accepts only an ok status', () => {
    expect(healthSchema.parse({ status: 'ok' })).toEqual({ status: 'ok' });
    expect(healthSchema.safeParse({ status: 'down' }).success).toBe(false);
  });
});
