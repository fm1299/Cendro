import { DrizzleQueryError } from 'drizzle-orm';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';

import { serializeError } from './serialize-error';

type Logged = { type: string; message: string; stack: string; code?: string };

/** What pino writes for `{ err }`, through the same wrapping that pino-http applies. */
function logged(err: unknown): { error: Logged; raw: string } {
  let raw = '';
  const logger = pino(
    { serializers: { err: pino.stdSerializers.wrapErrorSerializer(serializeError as never) } },
    { write: (text: string) => void (raw += text) },
  );
  logger.error({ err }, 'Unhandled error');
  return { error: (JSON.parse(raw) as { err: Logged }).err, raw };
}

/** Shaped like the errors of `pg`. */
const databaseError = (code: string, message: string) =>
  Object.assign(new Error(message), { severity: 'ERROR', code, detail: 'Key (email)=(SECRET-1)' });

const query = 'insert into "users" ("email", "password_hash") values ($1, $2)';

const queryError = (cause: Error) =>
  new DrizzleQueryError(query, ['SECRET-2', 'SECRET-3\n    at SECRET-4'], cause);

describe('serializeError', () => {
  it('logs a failed query without its parameters', () => {
    const { error, raw } = logged(
      queryError(databaseError('23505', 'duplicate key value violates unique constraint "users_email"')),
    );

    expect(error.message).toBe(
      `Failed query: ${query}: duplicate key value violates unique constraint "users_email"`,
    );
    expect(error.stack).toContain(' at ');
    expect(error.stack).toContain('users_email');
    expect(raw).not.toContain('SECRET');
  });

  it('drops the value that a data exception quotes', () => {
    const cause = databaseError('22P02', 'invalid input syntax for type uuid: "SECRET-5"');

    for (const thrown of [cause, queryError(cause)]) {
      const { error, raw } = logged(thrown);

      expect(error.message).toContain('invalid data (SQLSTATE 22P02)');
      expect(raw).not.toContain('SECRET');
    }
  });

  it('cleans a failed query that another error wraps', () => {
    const wrapper = new Error('could not register', {
      cause: queryError(databaseError('08006', 'connection failure')),
    });
    const { error, raw } = logged(wrapper);

    expect(error.message).toBe(`could not register: Failed query: ${query}: connection failure`);
    expect(raw).not.toContain('SECRET');
  });

  it('leaves other errors as they are', () => {
    const { error } = logged(Object.assign(new TypeError('x is not a function'), { code: 'E_X' }));

    expect(error).toMatchObject({ type: 'TypeError', message: 'x is not a function', code: 'E_X' });
    expect(error.stack).toContain('TypeError: x is not a function');
  });

  it('keeps a thrown value that is not an object', () => {
    expect(serializeError('it was only text' as never)).toEqual({ message: 'it was only text' });
  });
});
