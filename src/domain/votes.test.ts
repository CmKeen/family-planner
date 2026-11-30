import { describe, expect, it } from 'vitest';
import { countsForDish, votableAfterLock } from './votes';

const t = (s: string) => new Date(`2026-12-07T${s}:00Z`);

describe('countsForDish', () => {
  it('keeps every vote when the meal never changed', () => {
    expect(countsForDish({ updatedAt: t('10:00') }, null)).toBe(true);
  });

  it('drops a vote cast before the dish changed, keeps one cast after', () => {
    expect(countsForDish({ updatedAt: t('10:00') }, t('11:00'))).toBe(false);
    expect(countsForDish({ updatedAt: t('12:00') }, t('11:00'))).toBe(true);
  });
});

describe('votableAfterLock', () => {
  it('opens voting on a meal changed after the menu was locked', () => {
    expect(votableAfterLock({ changedAt: t('12:00') }, { status: 'locked', lockedAt: t('11:00') })).toBe(true);
  });

  it('keeps it closed for meals unchanged since the lock, or weeks not locked', () => {
    expect(votableAfterLock({ changedAt: null }, { status: 'locked', lockedAt: t('11:00') })).toBe(false);
    expect(votableAfterLock({ changedAt: t('10:00') }, { status: 'locked', lockedAt: t('11:00') })).toBe(false);
    expect(votableAfterLock({ changedAt: t('12:00') }, { status: 'open', lockedAt: null })).toBe(false);
  });
});
