import { z } from 'zod';

/** The settings the API reads. Each milestone adds the variables it starts to use. */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

export const databaseEnvSchema = envSchema.pick({ DATABASE_URL: true });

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
