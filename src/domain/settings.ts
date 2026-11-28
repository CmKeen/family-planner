import { z } from 'zod';
import { DEFAULT_FORBIDDEN_INGREDIENTS } from './kosher';
import type { Weekday } from './types';

const weekday = z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide (HH:mm)');
const slotsOfDay = z.object({ lunch: z.boolean(), dinner: z.boolean() });

export const SettingsSchema = z.object({
  plannedSlots: z.object({
    mon: slotsOfDay,
    tue: slotsOfDay,
    wed: slotsOfDay,
    thu: slotsOfDay,
    fri: slotsOfDay,
    sat: slotsOfDay,
    sun: slotsOfDay,
  }),
  draftAt: z.object({ day: weekday, time: hhmm }),
  deadlineAt: z.object({ day: weekday, time: hhmm }),
  discoveriesPerWeek: z.number().int().min(0).max(3),
  bossPreview: z.boolean(),
  autoLock: z.boolean(),
  varietyWeeks: z.number().int().min(0).max(8),
  forbiddenIngredients: z.array(z.string().min(1)),
  forbidFishWithMeat: z.boolean(),
  saturdayDinner: z.enum(['simple', 'none']),
  tonightNotifyTime: hhmm,
  aiProvider: z.enum(['deepseek', 'gemini', 'none']),
  timezone: z.literal('Europe/Brussels'),
});

export type Settings = z.infer<typeof SettingsSchema>;

const dinnerOnly = { lunch: false, dinner: true };
const both = { lunch: true, dinner: true };

export const DEFAULT_SETTINGS: Settings = {
  plannedSlots: {
    mon: dinnerOnly,
    tue: dinnerOnly,
    wed: both,
    thu: dinnerOnly,
    fri: dinnerOnly,
    sat: both,
    sun: both,
  } satisfies Record<Weekday, { lunch: boolean; dinner: boolean }>,
  draftAt: { day: 'fri', time: '18:00' },
  deadlineAt: { day: 'sun', time: '18:00' },
  discoveriesPerWeek: 2,
  bossPreview: false,
  autoLock: false,
  varietyWeeks: 2,
  forbiddenIngredients: DEFAULT_FORBIDDEN_INGREDIENTS,
  forbidFishWithMeat: false,
  saturdayDinner: 'simple',
  tonightNotifyTime: '17:00',
  aiProvider: 'deepseek',
  timezone: 'Europe/Brussels',
};
