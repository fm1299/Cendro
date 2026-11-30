/** Reading what PostgreSQL said about a failed query. */

const UNIQUE_VIOLATION = '23505';

/** The unique constraint or index a query violated, or null for any other error. */
export function violatedUniqueConstraint(error: unknown): string | null {
  // Drizzle wraps the driver's error, which names the constraint.
  const cause = error instanceof Error ? error.cause : undefined;
  if (
    typeof cause === 'object' &&
    cause !== null &&
    'code' in cause &&
    cause.code === UNIQUE_VIOLATION &&
    'constraint' in cause &&
    typeof cause.constraint === 'string'
  ) {
    return cause.constraint;
  }
  return null;
}
