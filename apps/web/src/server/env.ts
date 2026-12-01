import 'server-only';

import { z } from 'zod';

/** A variable set to nothing, such as `APP_ORIGIN=` in `.env`, is one that is not set. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const serverEnvSchema = z.object({
  /** Where the API listens, without the `/v1`. */
  API_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.url().default('http://localhost:3001'),
  ),
  /** Shared with the API, which then counts rate limits by the browser's address (ARCHITECTURE §6). */
  BFF_SECRET: optional(z.string().min(32)),
  /** The address the browser uses. Without it, the address of each request is trusted. */
  APP_ORIGIN: optional(z.url()),
  /** Reverse proxies in front of this server. They pass the browser's address on in `X-Forwarded-For`. */
  WEB_TRUST_PROXY: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(0).max(10).default(0),
  ),
});

export type ServerEnv = {
  apiUrl: string;
  bffSecret: string | undefined;
  appOrigin: string | undefined;
  trustedProxies: number;
};

/** Throws, naming each bad variable but not its value, which may be a secret. */
export function readServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment variables:\n${problems.join('\n')}`);
  }
  const { API_URL, BFF_SECRET, APP_ORIGIN, WEB_TRUST_PROXY } = result.data;
  return {
    apiUrl: new URL(API_URL).origin,
    bffSecret: BFF_SECRET,
    appOrigin: APP_ORIGIN ? new URL(APP_ORIGIN).origin : undefined,
    trustedProxies: WEB_TRUST_PROXY,
  };
}
