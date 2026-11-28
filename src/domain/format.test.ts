import { describe, expect, it } from 'vitest';
import { formatCountdown, formatDeadline, formatLongDate, formatShortDate } from './format';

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
