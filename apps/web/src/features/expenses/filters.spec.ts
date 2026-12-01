import { describe, expect, it } from 'vitest';

import { activeFilterCount, filtersToSearch, parseFilters } from './filters';

const parse = (query: string) => parseFilters(new URLSearchParams(query));

const CATEGORY = '01890a5d-ac96-774b-bcce-b302099a8057';
const TAG = '01890a5d-ac96-774b-bcce-b302099a8058';

describe('parseFilters', () => {
  it('reads every filter', () => {
    const filters = parse(
      `q=coffee&merchant=Cafe&from=2026-06-01&to=2026-06-30&minAmount=500&maxAmount=2000` +
        `&categoryId=${CATEGORY}&categoryId=none&tagId=${TAG}&sort=amount&order=asc`,
    );

    expect(filters).toEqual({
      q: 'coffee',
      merchant: 'Cafe',
      from: '2026-06-01',
      to: '2026-06-30',
      minAmount: 500,
      maxAmount: 2000,
      categoryId: [CATEGORY, 'none'],
      tagId: [TAG],
      sort: 'amount',
      order: 'asc',
    });
  });

  it('is empty for an address without filters', () => {
    expect(parse('')).toEqual({});
  });

  it('leaves out only the parameters that are not valid', () => {
    const filters = parse(
      `from=yesterday&to=2026-06-30&minAmount=-5&maxAmount=1e3&categoryId=nope&tagId=${TAG}&sort=color&order=up`,
    );

    expect(filters).toEqual({ to: '2026-06-30', tagId: [TAG] });
  });

  it('ignores empty values', () => {
    expect(parse('q=&from=&categoryId=')).toEqual({});
  });

  it('does not keep the default order', () => {
    expect(parse('sort=occurredOn&order=desc')).toEqual({});
    expect(parse('sort=occurredOn&order=asc')).toEqual({ sort: 'occurredOn', order: 'asc' });
    expect(parse('order=asc')).toEqual({ order: 'asc' });
  });

  it('applies the schema’s own limits', () => {
    expect(parse(`q=${'a'.repeat(201)}`)).toEqual({});
    expect(parse('q=%20%20')).toEqual({});
  });
});

describe('filtersToSearch', () => {
  it('writes the filters in a fixed order', () => {
    const search = filtersToSearch({
      to: '2026-06-30',
      from: '2026-06-01',
      categoryId: [CATEGORY, 'none'],
      minAmount: 0,
      q: 'cafe & co',
      sort: 'amount',
      order: 'asc',
    });

    expect(search).toBe(
      `q=cafe+%26+co&from=2026-06-01&to=2026-06-30&minAmount=0&sort=amount&order=asc&categoryId=${CATEGORY}&categoryId=none`,
    );
  });

  it('writes nothing for no filters or for the default order', () => {
    expect(filtersToSearch({})).toBe('');
    expect(filtersToSearch({ sort: 'occurredOn', order: 'desc' })).toBe('');
  });

  it('leaves out empty values', () => {
    expect(filtersToSearch({ q: '', categoryId: [] })).toBe('');
  });

  it('reads back what it wrote', () => {
    const filters = {
      from: '2026-06-01',
      categoryId: [CATEGORY],
      tagId: [TAG],
      maxAmount: 900,
      sort: 'createdAt' as const,
    };

    expect(parse(filtersToSearch(filters))).toEqual(filters);
  });
});

describe('activeFilterCount', () => {
  it('counts filters but not the order', () => {
    expect(activeFilterCount({})).toBe(0);
    expect(activeFilterCount({ sort: 'amount', order: 'asc' })).toBe(0);
    expect(activeFilterCount({ from: '2026-06-01', categoryId: [CATEGORY], q: 'x', sort: 'amount' })).toBe(3);
    expect(activeFilterCount({ categoryId: [] })).toBe(0);
  });
});
