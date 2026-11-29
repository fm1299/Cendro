import { describe, expect, it } from 'vitest';

import { redactLogObject } from './redact';

describe('redactLogObject', () => {
  it('leaves errors and buffers as they are and does not change the original', () => {
    const error = new Error('boom');
    const buffer = Buffer.from('abc');
    const input = { err: error, buffer, user: { password: 'x', id: 'u1' } };

    const output = redactLogObject(input);

    expect(output.err).toBe(error);
    expect(output.buffer).toBe(buffer);
    expect(output.user).toEqual({ password: '[redacted]', id: 'u1' });
    expect(input.user.password).toBe('x');
  });

  it('stops on cycles', () => {
    const node: Record<string, unknown> = {};
    node.self = node;

    expect(JSON.stringify(redactLogObject(node))).toContain('[truncated]');
  });
});
