import { describe, expect, it } from 'vitest';
import { normalizeForMatch, parseDishList } from './text';

describe('parseDishList', () => {
  it('splits a pasted list on lines, commas and semicolons and strips bullets', () => {
    expect(parseDishList('- Tacos\n• Lasagnes, Couscous;  \n1. Quiche\n\n2) Soupe')).toEqual([
      'Tacos',
      'Lasagnes',
      'Couscous',
      'Quiche',
      'Soupe',
    ]);
  });
});

describe('normalizeForMatch', () => {
  it('ignores case, accents and punctuation', () => {
    expect(normalizeForMatch('  Des Lasagnes !')).toBe(normalizeForMatch('lasagnes'));
    expect(normalizeForMatch('Pâtes')).toBe('pates');
  });
});
