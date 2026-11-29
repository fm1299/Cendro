/**
 * Replaces sensitive values in anything an application log call is given (ARCHITECTURE §9, NFR-PRIV-3). It
 * matches key names at any depth, which pino's own path list can't do.
 */
const SENSITIVE_KEY = /password|token|^authorization$|^(set-)?cookie$|^parsedresult$|^messages$|^text$/i;

/** Token counts from the AI provider are figures, not credentials. */
const COUNT_KEYS = new Set(['tokensIn', 'tokensOut']);

const MAX_DEPTH = 8;

function isLeaf(value: object): boolean {
  // Errors have their own serializer, and requests, responses and buffers must not be copied.
  return value instanceof Error || value instanceof Date || ArrayBuffer.isView(value) || 'pipe' in value;
}

function redactValue(value: unknown, depth: number): unknown {
  if (value === null || typeof value !== 'object' || isLeaf(value)) {
    return value;
  }
  if (depth >= MAX_DEPTH) {
    return '[truncated]';
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      SENSITIVE_KEY.test(key) && !COUNT_KEYS.has(key) ? '[redacted]' : redactValue(child, depth + 1),
    ]),
  );
}

export function redactLogObject(object: Record<string, unknown>): Record<string, unknown> {
  return redactValue(object, 0) as Record<string, unknown>;
}
