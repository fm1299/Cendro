import { describe, expect, it } from 'vitest';

import { DATA_EXPORT_VERSION, dataExportChunks } from './data-export';

async function* pagesOf(...pages: unknown[][]) {
  for (const page of pages) {
    yield await Promise.resolve(page);
  }
}

async function collect(chunks: AsyncIterable<string>): Promise<string[]> {
  const all: string[] = [];
  for await (const chunk of chunks) {
    all.push(chunk);
  }
  return all;
}

const parts = {
  exportedAt: '2026-06-15T09:30:00.000Z',
  user: { id: 'u1', email: 'ana@example.com' },
  categories: [{ id: 'c1', name: 'Food' }],
  tags: [{ id: 't1', name: 'trip' }],
};

describe('dataExportChunks', () => {
  it('writes one JSON document, in the order the parts were given', async () => {
    const expenses = [{ id: 'e1', note: 'a "quote", a comma' }, { id: 'e2' }, { id: 'e3' }];

    const text = (
      await collect(
        dataExportChunks({ ...parts, expenses: pagesOf(expenses.slice(0, 2), expenses.slice(2)) }),
      )
    ).join('');

    expect(JSON.parse(text)).toEqual({
      version: DATA_EXPORT_VERSION,
      exportedAt: '2026-06-15T09:30:00.000Z',
      user: { id: 'u1', email: 'ana@example.com' },
      categories: [{ id: 'c1', name: 'Food' }],
      tags: [{ id: 't1', name: 'trip' }],
      expenses,
    });
  });

  it('writes an empty list for a user without expenses, even when pages come back empty', async () => {
    const text = (await collect(dataExportChunks({ ...parts, expenses: pagesOf([], []) }))).join('');

    expect(JSON.parse(text)).toMatchObject({ expenses: [] });
  });

  it('writes the expenses one by one, as the pages arrive', async () => {
    const asked: number[] = [];
    async function* source() {
      for (const number of [1, 2]) {
        asked.push(number);
        yield await Promise.resolve([{ id: `e${number}a` }, { id: `e${number}b` }]);
      }
    }
    const chunks = dataExportChunks({ ...parts, expenses: source() });

    await chunks.next();
    await chunks.next();
    expect(asked).toEqual([]);
    await chunks.next();
    expect(asked).toEqual([1]);
    await chunks.next();
    expect(asked).toEqual([1]);
    await chunks.next();
    expect(asked).toEqual([1, 2]);
  });

  it('keeps text that would break JSON, and text that looks like JSON, as text', async () => {
    const note = '"},"injected":{"x":1,"y":"\n' + String.fromCharCode(0x2028);

    const text = (
      await collect(dataExportChunks({ ...parts, expenses: pagesOf([{ id: 'e1', note }]) }))
    ).join('');

    const parsed = JSON.parse(text) as { expenses: { note: string }[]; injected?: unknown };
    expect(parsed.expenses[0]?.note).toBe(note);
    expect(parsed.injected).toBeUndefined();
  });
});
