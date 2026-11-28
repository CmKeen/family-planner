import { WEEKDAYS, type Weekday } from './types';

export const TIMEZONE = 'Europe/Brussels';

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function brusselsParts(d: Date) {
  const p = Object.fromEntries(partsFormatter.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second };
}

/** Offset of Brussels from UTC at instant `d`, in minutes (60 in winter, 120 in summer). */
function offsetMinutes(d: Date): number {
  const p = brusselsParts(d);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/** Brussels wall-clock `date` (YYYY-MM-DD) + `time` (HH:mm) → UTC instant. */
export function brusselsToUtc(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  const naive = Date.UTC(y, m - 1, d, h, min);
  // Two passes settle the offset correctly around DST transitions.
  let guess = naive - offsetMinutes(new Date(naive)) * 60000;
  guess = naive - offsetMinutes(new Date(guess)) * 60000;
  return new Date(guess);
}

const pad = (n: number) => String(n).padStart(2, '0');

export function utcToBrusselsDate(d: Date): string {
  const p = brusselsParts(d);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function brusselsTime(d: Date): string {
  const p = brusselsParts(d);
  return `${pad(p.h)}:${pad(p.min)}`;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function weekdayOf(date: string): Weekday {
  const [y, m, d] = date.split('-').map(Number);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return WEEKDAYS[(js + 6) % 7];
}

/** Monday of the Brussels week containing `now`. */
export function currentWeekStart(now: Date): string {
  const today = utcToBrusselsDate(now);
  return addDays(today, -WEEKDAYS.indexOf(weekdayOf(today)));
}

/** The Monday after the current Brussels week. */
export function nextWeekStart(now: Date): string {
  return addDays(currentWeekStart(now), 7);
}

/**
 * Instant of `day` at `time` (Brussels) either in the week before `weekStart`
 * ('before': where the draft and deadline of that week live) or in the same week.
 */
export function occurrenceInWeek(weekStart: string, day: Weekday, time: string, which: 'before' | 'same'): Date {
  const offset = WEEKDAYS.indexOf(day) - (which === 'before' ? 7 : 0);
  return brusselsToUtc(addDays(weekStart, offset), time);
}
