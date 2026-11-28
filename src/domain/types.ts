/** Shared domain types. Pure: no I/O, no framework imports. */

export type KosherCategory = 'meat' | 'dairy' | 'parve';
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type Slot = 'lunch' | 'dinner';
export type SlotKind = 'normal' | 'quick' | 'shabbat' | 'keeps_warm' | 'simple';
export type Opinion = 'love' | 'like' | 'dislike';

export const WEEKDAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const DISH_TAGS = [
  'quick',
  'vegetarian',
  'light',
  'comfort',
  'festive',
  'keeps_warm',
  'summer',
  'winter',
  'fish',
] as const;
export type DishTag = (typeof DISH_TAGS)[number];
