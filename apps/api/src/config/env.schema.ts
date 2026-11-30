import { z } from 'zod';

/** What `.env.example` ships. Anyone can read it, so production refuses it. */
const PLACEHOLDER_SECRET_PREFIX = 'local-only-placeholder';

/** HS256 needs a key at least as long as its 256-bit output. */
const secretSchema = z.string().min(32);

const variables = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  /** Signs access tokens and derives refresh token rotations. */
  JWT_SECRET: secretSchema,
  /** The secret being rotated out. Access tokens signed with it stay valid until they expire. */
  JWT_SECRET_PREVIOUS: secretSchema.optional(),
  /**
   * How many reverse proxies sit in front of the API. Rate limits are per client address, which is read from
   * `X-Forwarded-For` only as far as this says it can be trusted.
   */
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
});

/** The settings the API reads. Each milestone adds the variables it starts to use. */
export const envSchema = variables.superRefine((env, context) => {
  if (env.NODE_ENV === 'production' && env.JWT_SECRET.startsWith(PLACEHOLDER_SECRET_PREFIX)) {
    context.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'Replace the placeholder secret' });
  }
});

export const databaseEnvSchema = variables.pick({ DATABASE_URL: true });

export type Env = z.infer<typeof envSchema>;

/** Throws an error naming every bad variable, without repeating any value, since values may be secrets. */
export function parseEnv<T>(source: Record<string, string | undefined>, schema: z.ZodType<T>): T {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment variables:\n${problems.join('\n')}`);
  }
  return result.data;
}
