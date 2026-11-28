import { describe, expect, it } from 'vitest';
import { buildSlots } from './slots';
import { DEFAULT_SETTINGS } from './settings';

const members = ['mum', 'dad', 'kid1', 'kid2'];
const base = { weekStart: '2026-12-07', settings: DEFAULT_SETTINGS, memberIds: members, absences: [], busyDates: [] };
const find = (slots: ReturnType<typeof buildSlots>, date: string, slot: 'lunch' | 'dinner') =>
  slots.find((s) => s.date === date && s.slot === slot);

describe('buildSlots', () => {
  it('default settings plan 10 slots', () => {
    const slots = buildSlots(base);
    expect(slots).toHaveLength(10);
    expect(slots.filter((s) => s.slot === 'lunch').map((s) => s.weekday)).toEqual(['wed', 'sat', 'sun']);
    expect(slots.every((s) => s.presentMemberIds.length === 4)).toBe(true);
  });

  it('friday dinner is shabbat, saturday lunch keeps_warm, saturday dinner simple', () => {
    const slots = buildSlots(base);
    expect(find(slots, '2026-12-11', 'dinner')?.kind).toBe('shabbat');
    expect(find(slots, '2026-12-12', 'lunch')?.kind).toBe('keeps_warm');
    expect(find(slots, '2026-12-12', 'dinner')?.kind).toBe('simple');
    expect(find(slots, '2026-12-07', 'dinner')?.kind).toBe('normal');
  });

  it('saturdayDinner none removes the slot', () => {
    const slots = buildSlots({ ...base, settings: { ...DEFAULT_SETTINGS, saturdayDinner: 'none' } });
    expect(find(slots, '2026-12-12', 'dinner')).toBeUndefined();
    expect(slots).toHaveLength(9);
  });

  it('busy date makes dinner quick but not shabbat', () => {
    const slots = buildSlots({ ...base, busyDates: ['2026-12-08', '2026-12-11'] });
    expect(find(slots, '2026-12-08', 'dinner')?.kind).toBe('quick');
    expect(find(slots, '2026-12-11', 'dinner')?.kind).toBe('shabbat');
  });

  it('slot omitted when everyone is absent', () => {
    const absences = members.map((memberId) => ({ memberId, date: '2026-12-08', slot: null }));
    const slots = buildSlots({ ...base, absences });
    expect(find(slots, '2026-12-08', 'dinner')).toBeUndefined();
  });

  it('partial absence lists present members only', () => {
    const absences = [
      { memberId: 'kid1', date: '2026-12-09', slot: 'dinner' as const },
      { memberId: 'kid2', date: '2026-12-09', slot: null },
    ];
    const slots = buildSlots({ ...base, absences });
    expect(find(slots, '2026-12-09', 'dinner')?.presentMemberIds).toEqual(['mum', 'dad']);
    expect(find(slots, '2026-12-09', 'lunch')?.presentMemberIds).toEqual(['mum', 'dad', 'kid1']);
  });
});
