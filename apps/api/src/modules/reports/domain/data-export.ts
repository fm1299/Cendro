/** What a user can take away of their own data (NFR-PRIV-1). */
export type DataExportParts = {
  /** When the copy was made, as a timestamp. */
  exportedAt: string;
  user: unknown;
  categories: readonly unknown[];
  tags: readonly unknown[];
  /** In pages, which are read as the file is written. */
  expenses: AsyncIterable<readonly unknown[]>;
};

/** The version of the file's layout, for whoever reads it later. */
export const DATA_EXPORT_VERSION = 1;

/**
 * The file as JSON text, in pieces. The small parts are written at once and the expenses page by page, as the
 * pages arrive, so a user with a great many of them never has them all in memory. Joined, the pieces are one
 * JSON document.
 */
export async function* dataExportChunks({
  exportedAt,
  user,
  categories,
  tags,
  expenses,
}: DataExportParts): AsyncGenerator<string> {
  yield `{"version":${DATA_EXPORT_VERSION},"exportedAt":${JSON.stringify(exportedAt)},"user":${JSON.stringify(user)},`;
  yield `"categories":${JSON.stringify(categories)},"tags":${JSON.stringify(tags)},"expenses":[`;
  let first = true;
  for await (const page of expenses) {
    for (const expense of page) {
      yield (first ? '' : ',') + JSON.stringify(expense);
      first = false;
    }
  }
  yield ']}';
}
