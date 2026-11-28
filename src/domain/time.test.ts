import { describe, expect, it } from 'vitest';
import {
  addDays,
  brusselsTime,
  brusselsToUtc,
  nextWeekStart,
  occurrenceInWeek,
  utcToBrusselsDate,
  weekdayOf,
} from './time';

describe('time', () => {
  it('converts Brussels wall-clock to UTC in summer and winter', () => {
    expect(brusselsToUtc('2026-07-03', '18:00').toISOString()).toBe('2026-07-03T16:00:00.000Z');
    expect(brusselsToUtc('2026-12-04', '18:00').toISOString()).toBe('2026-12-04T17:00:00.000Z');
  });

  it('converts UTC back to Brussels date and time', () => {
    expect(utcToBrusselsDate(new Date('2026-12-06T23:30:00Z'))).toBe('2026-12-07');
    expect(brusselsTime(new Date('2026-07-03T16:05:00Z'))).toBe('18:05');
  });

  it('computes draft and deadline across the March DST change', () => {
    expect(occurrenceInWeek('2027-03-29', 'fri', '18:00', 'before').toISOString()).toBe('2027-03-26T17:00:00.000Z');
    expect(occurrenceInWeek('2027-03-29', 'sun', '18:00', 'before').toISOString()).toBe('2027-03-28T16:00:00.000Z');
    expect(occurrenceInWeek('2027-03-29', 'wed', '12:00', 'same').toISOString()).toBe('2027-03-31T10:00:00.000Z');
  });

  it('finds the next week start (Monday after the current Brussels week)', () => {
    expect(nextWeekStart(new Date('2026-12-04T17:00:00Z'))).toBe('2026-12-07'); // Friday
    expect(nextWeekStart(new Date('2026-12-06T23:30:00Z'))).toBe('2026-12-14'); // already Monday in Brussels
    expect(nextWeekStart(new Date('2026-12-07T10:00:00Z'))).toBe('2026-12-14'); // Monday
  });

  it('handles calendar helpers', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(weekdayOf('2026-12-04')).toBe('fri');
  });
});
