import { describe, expect, it } from 'vitest';
import { alreadyPlannedLabel, formatCountdown, formatDeadline, formatLongDate, formatShortDate } from './format';

describe('format', () => {
  it('formats a deadline in Brussels time', () => {
    expect(formatDeadline(new Date('2027-03-28T16:00:00Z'))).toBe('dimanche 18:00');
  });
  it('formats dates in French', () => {
    expect(formatLongDate('2026-12-04')).toBe('Vendredi 4 décembre');
    expect(formatShortDate('2026-12-04')).toBe('Ven. 4 déc.');
    expect(formatShortDate('2026-06-01')).toBe('Lun. 1 juin');
  });
  it('formats a countdown', () => {
    const now = new Date('2026-12-04T10:00:00Z');
    expect(formatCountdown(new Date('2026-12-06T14:30:00Z'), now)).toBe('2 j 4 h');
    expect(formatCountdown(new Date('2026-12-04T13:10:00Z'), now)).toBe('3 h');
    expect(formatCountdown(new Date('2026-12-04T10:30:00Z'), now)).toBe("moins d'1 h");
    expect(formatCountdown(new Date('2026-12-04T09:00:00Z'), now)).toBe('terminé');
  });
});

describe('alreadyPlannedLabel', () => {
  const meals = [
    { id: 'm1', date: '2026-12-07', slot: 'dinner' as const, dishId: 'tacos' },
    { id: 'm2', date: '2026-12-10', slot: 'lunch' as const, dishId: 'tacos' },
    { id: 'm3', date: '2026-12-11', slot: 'dinner' as const, dishId: 'pizza' },
  ];

  it('names every other meal where the dish is already planned', () => {
    expect(alreadyPlannedLabel(meals, 'tacos', 'm3')).toBe('Déjà prévu lundi soir, jeudi midi');
  });

  it('ignores the meal being changed and dishes not in the week', () => {
    expect(alreadyPlannedLabel(meals, 'pizza', 'm3')).toBeNull();
    expect(alreadyPlannedLabel(meals, 'sushi', 'm1')).toBeNull();
    expect(alreadyPlannedLabel(meals, 'tacos', 'm1')).toBe('Déjà prévu jeudi midi');
  });
});
