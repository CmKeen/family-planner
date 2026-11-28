import type { Settings } from './settings';
import { addDays, weekdayOf } from './time';
import { WEEKDAYS, type Slot, type SlotKind, type Weekday } from './types';

export interface PlannedSlot {
  date: string;
  weekday: Weekday;
  slot: Slot;
  kind: SlotKind;
  presentMemberIds: string[];
}

export interface AbsenceFact {
  memberId: string;
  date: string;
  /** null = the whole day */
  slot: Slot | null;
}

export interface BuildSlotsInput {
  weekStart: string;
  settings: Settings;
  memberIds: string[];
  absences: AbsenceFact[];
  busyDates: string[];
}

export function slotKindFor(weekday: Weekday, slot: Slot, busy: boolean): SlotKind {
  if (weekday === 'fri' && slot === 'dinner') return 'shabbat';
  if (weekday === 'sat' && slot === 'lunch') return 'keeps_warm';
  if (weekday === 'sat' && slot === 'dinner') return 'simple';
  if (busy && slot === 'dinner') return 'quick';
  return 'normal';
}

export function presentMembers(memberIds: string[], absences: AbsenceFact[], date: string, slot: Slot): string[] {
  return memberIds.filter(
    (id) => !absences.some((a) => a.memberId === id && a.date === date && (a.slot === null || a.slot === slot)),
  );
}

export function buildSlots(input: BuildSlotsInput): PlannedSlot[] {
  const { weekStart, settings, memberIds, absences, busyDates } = input;
  const result: PlannedSlot[] = [];

  WEEKDAYS.forEach((_, i) => {
    const date = addDays(weekStart, i);
    const weekday = weekdayOf(date);
    const planned = settings.plannedSlots[weekday];

    for (const slot of ['lunch', 'dinner'] as const) {
      if (!planned[slot]) continue;
      if (weekday === 'sat' && slot === 'dinner' && settings.saturdayDinner === 'none') continue;
      const presentMemberIds = presentMembers(memberIds, absences, date, slot);
      if (presentMemberIds.length === 0) continue;
      result.push({
        date,
        weekday,
        slot,
        kind: slotKindFor(weekday, slot, busyDates.includes(date)),
        presentMemberIds,
      });
    }
  });

  return result;
}
