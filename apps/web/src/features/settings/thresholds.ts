/**
 * Reads what was typed for the budget alerts, such as `80, 100` or `80 100`, as percentages. Anything that
 * is not a list of whole numbers gives null, so that the form can say so instead of guessing.
 */
export function parseThresholds(text: string): number[] | null {
  const parts = text.split(/[\s,;]+/).filter((part) => part !== '');
  if (parts.length === 0 || !parts.every((part) => /^\d{1,4}$/.test(part))) {
    return null;
  }
  return parts.map(Number);
}

/** The percentages the way a person would type them. */
export function formatThresholds(thresholds: readonly number[]): string {
  return thresholds.join(', ');
}
