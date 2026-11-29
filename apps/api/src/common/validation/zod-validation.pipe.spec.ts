import { createTagSchema } from '@expenses/shared';
import type { ArgumentMetadata } from '@nestjs/common';
import { createZodDto } from 'nestjs-zod';
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { ZodValidationPipe } from './zod-validation.pipe';

class CreateTagDto extends createZodDto(createTagSchema) {}

const pipe = new ZodValidationPipe();
const id = '01890a5d-ac96-774b-bcce-b302099a8057';
const body: ArgumentMetadata = { type: 'body', metatype: CreateTagDto };

describe('ZodValidationPipe', () => {
  it('returns the parsed value, without unknown fields', () => {
    expect(pipe.transform({ id, name: ' travel ', userId: 'x' }, body)).toEqual({ id, name: 'travel' });
  });

  it('throws the ZodError of the shared schema', () => {
    expect(() => pipe.transform({ id, name: '' }, body)).toThrow(ZodError);
  });

  it.each(['body', 'query'] as const)('refuses a %s that has no schema', (type) => {
    expect(() => pipe.transform({}, { type, metatype: Object })).toThrow('has no schema');
    expect(() => pipe.transform({}, { type })).toThrow('has no schema');
  });

  it.each(['param', 'custom'] as const)('passes a %s without a schema through', (type) => {
    expect(pipe.transform('value', { type, metatype: String })).toBe('value');
  });
});
