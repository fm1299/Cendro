import { z } from 'zod';

import { ERROR_CODES } from './codes.js';

export const errorCodeSchema = z.enum(ERROR_CODES);

export const fieldErrorSchema = z.object({
  /** The Zod issue path joined with `.` */
  path: z.string(),
  code: z.string(),
  message: z.string(),
});

/** An RFC 9457 `application/problem+json` body. */
export const problemDetailsSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.int().min(400).max(599),
  code: errorCodeSchema,
  detail: z.string().optional(),
  requestId: z.string(),
  /** Present only for validation failures. */
  errors: z.array(fieldErrorSchema).optional(),
  /** Data specific to the code, such as `current` or `retryAfterSeconds`. */
  details: z.record(z.string(), z.unknown()).optional(),
});

/**
 * For clients reading a response. An installed app can be older than the API, so a code it doesn't know
 * becomes `INTERNAL`, the generic error, and the rest of the problem is kept. The API itself uses the strict
 * {@link problemDetailsSchema}.
 */
export const clientProblemDetailsSchema = problemDetailsSchema.extend({
  code: z.preprocess(
    (code) => (typeof code === 'string' && !errorCodeSchema.safeParse(code).success ? 'INTERNAL' : code),
    errorCodeSchema,
  ),
});

export type FieldError = z.infer<typeof fieldErrorSchema>;
export type ProblemDetails = z.infer<typeof problemDetailsSchema>;
