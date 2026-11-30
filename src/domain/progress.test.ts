import { describe, expect, it } from 'vitest';
import { remainingToReview } from './progress';

describe('remainingToReview', () => {
  it('counts dish meals the member neither voted on nor is absent for', () => {
    const meals = [
      { hasDish: true, voterIds: ['a'], absentIds: [] },
      { hasDish: true, voterIds: [], absentIds: ['a'] },
      { hasDish: true, voterIds: ['b'], absentIds: [] },
      { hasDish: false, voterIds: [], absentIds: [] },
    ];
    expect(remainingToReview(meals, 'a')).toBe(1);
    expect(remainingToReview(meals, 'b')).toBe(2);
  });
});
