import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import * as contracts from './index.js';
import { problemDetailsSchema } from '../errors/index.js';

// OpenAPI is generated from these schemas, so each one has to be describable as JSON Schema.
const schemas = Object.entries({ ...contracts, problemDetailsSchema }).flatMap(([name, value]) =>
  value instanceof z.ZodType ? [[name, value] as const] : [],
);

describe('JSON Schema conversion', () => {
  it.each(schemas)('describes %s', (_name, schema) => {
    expect(() => z.toJSONSchema(schema, { io: 'input' })).not.toThrow();
  });
});
