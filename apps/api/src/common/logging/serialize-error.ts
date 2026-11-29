import { DrizzleQueryError } from 'drizzle-orm';

/** An error as pino's standard serializer hands it over, with the original in `raw`. */
type SerializedError = {
  type?: string;
  message?: string;
  stack?: string;
  code?: unknown;
  raw?: unknown;
};

/** The message to log instead of `error`'s own, or null when its own is safe. */
function safeMessage(error: Error): string | null {
  // Drizzle's message lists every parameter: emails, password hashes, notes. The query has placeholders.
  if (error instanceof DrizzleQueryError) {
    return `Failed query: ${error.query}`;
  }
  // PostgreSQL's data exceptions (SQLSTATE class 22) quote the value they reject.
  if ('severity' in error && 'code' in error && String(error.code).startsWith('22')) {
    return `invalid data (SQLSTATE ${String(error.code)})`;
  }
  return null;
}

/** Rewrites unsafe messages wherever they appear, since a message and stack also repeat their causes'. */
function scrub(text: string | undefined, error: unknown): string | undefined {
  let result = text;
  let link = error;
  // The limit guards against an error that is its own cause.
  for (let depth = 0; result && link instanceof Error && depth < 10; depth += 1) {
    const replacement = safeMessage(link);
    if (replacement !== null && link.message !== '') {
      // A function, because `$1` in a query would otherwise be read as a replacement pattern.
      result = result.replaceAll(link.message, () => replacement);
    }
    link = link.cause;
  }
  return result;
}

/** Only these fields, because libraries attach request bodies and query parameters to their errors. */
export function serializeError(error: SerializedError) {
  // Anything can be thrown, and a bare string has none of these fields.
  if (typeof error !== 'object') {
    return { message: String(error) };
  }
  return {
    type: error.type,
    message: scrub(error.message, error.raw),
    stack: scrub(error.stack, error.raw),
    code: error.code,
  };
}
