import { brusselsTime, utcToBrusselsDate, weekdayOf } from './time';
import type { Slot, Weekday } from './types';

export const DAY_FR: Record<Weekday, string> = {
  mon: 'lundi',
  tue: 'mardi',
  wed: 'mercredi',
  thu: 'jeudi',
  fri: 'vendredi',
  sat: 'samedi',
  sun: 'dimanche',
};

export function dayNameFr(date: string): string {
  return DAY_FR[weekdayOf(date)];
}

/** "dimanche 18:00", in Brussels time. */
export function formatDeadline(d: Date): string {
  return `${dayNameFr(utcToBrusselsDate(d))} ${brusselsTime(d)}`;
}

const MONTH_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** "Jeudi 4 décembre" */
export function formatLongDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  const day = dayNameFr(date);
  return `${day[0].toUpperCase()}${day.slice(1)} ${d} ${MONTH_FR[m - 1]}`;
}

const MONTH_SHORT_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** "Ven. 4 déc." */
export function formatShortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  const day = dayNameFr(date);
  return `${day[0].toUpperCase()}${day.slice(1, 3)}. ${d} ${MONTH_SHORT_FR[m - 1]}`;
}

export const SLOT_FR: Record<Slot, string> = { lunch: 'Midi', dinner: 'Soir' };

/** Whole hours/days left before `deadline`: "2 j 4 h", "3 h", "moins d'1 h". */
export function formatCountdown(deadline: Date, now: Date): string {
  const ms = deadline.getTime() - now.getTime();
  if (ms <= 0) return 'terminé';
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return "moins d'1 h";
  const days = Math.floor(hours / 24);
  return days > 0 ? `${days} j ${hours % 24} h` : `${hours} h`;
}

/** "Déjà prévu lundi soir, jeudi midi": where else this week a dish is planned (null if nowhere else). */
export function alreadyPlannedLabel(
  meals: { id: string; date: string; slot: Slot; dishId: string | null }[],
  dishId: string,
  exceptMealId: string,
): string | null {
  const where = meals
    .filter((m) => m.dishId === dishId && m.id !== exceptMealId)
    .map((m) => `${dayNameFr(m.date)} ${m.slot === 'lunch' ? 'midi' : 'soir'}`);
  return where.length ? `Déjà prévu ${where.join(', ')}` : null;
}
