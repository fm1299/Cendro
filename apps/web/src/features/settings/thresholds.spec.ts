import { describe, expect, it } from 'vitest';

import { formatThresholds, parseThresholds } from './thresholds';

describe('parseThresholds', () => {
  it.each([
    ['80, 100', [80, 100]],
    ['80,100', [80, 100]],
    ['80 100', [80, 100]],
    ['  50 ; 80;100  ', [50, 80, 100]],
    ['100', [100]],
    ['120, 150', [120, 150]],
  ])('reads %j as %j', (text, expected) => {
    expect(parseThresholds(text)).toEqual(expected);
  });

  it.each(['', '   ', ',', 'eighty', '80%', '80.5', '-5', '8 0 x', '1e2', '12345'])(
    'does not read %j',
    (text) => {
      expect(parseThresholds(text)).toBeNull();
    },
  );

  it('keeps the order and repeats, for the schema to judge', () => {
    expect(parseThresholds('100, 80, 80')).toEqual([100, 80, 80]);
  });
});

describe('formatThresholds', () => {
  it('writes them the way they are read', () => {
    expect(formatThresholds([80, 100])).toBe('80, 100');
    expect(parseThresholds(formatThresholds([50, 90, 100]))).toEqual([50, 90, 100]);
  });
});
