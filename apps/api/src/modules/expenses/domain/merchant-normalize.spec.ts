import { describe, expect, it } from 'vitest';

import { normalizeMerchant } from './merchant-normalize';

describe('normalizeMerchant', () => {
  it.each([
    ['Starbucks', 'starbucks'],
    ['  STARBUCKS   #1234 ', 'starbucks'],
    ['Starbucks Store 042', 'starbucks'],
    ['Starbucks - Store #42', 'starbucks'],
    ['Wong Tienda 7', 'wong'],
    ['Metro Sucursal 12', 'metro'],
    ['Tambo No. 118', 'tambo'],
    ['SHELL 00123 4567', 'shell'],
    ["McDonald's", 'mcdonalds'],
    ['Café Olé, S.A.C.', 'cafe ole s a c'],
    ['7-Eleven', '7 eleven'],
    ['Studio 54', 'studio 54'],
    ['1850', '1850'],
    ['#123', '123'],
    ['Ｎｏｖａ', 'ｎｏｖａ'],
    ['Пятёрочка', 'пятёрочка'],
    ['セブン-イレブン', 'セブン イレブン'],
    ['ร้านกาแฟ', 'ร้านกาแฟ'],
  ])('reads %j as %j', (merchant, normalized) => {
    expect(normalizeMerchant(merchant)).toBe(normalized);
  });

  it.each(['', '   ', '--- !!!'])('finds nothing in %j', (merchant) => {
    expect(normalizeMerchant(merchant)).toBeNull();
  });

  it('reads a name the same once normalized', () => {
    const once = normalizeMerchant('Café Olé Store #12') ?? '';

    expect(normalizeMerchant(once)).toBe(once);
  });
});
