import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  check,
  date,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const roleEnum = pgEnum('role', ['boss', 'member']);
export const kosherCategoryEnum = pgEnum('kosher_category', ['meat', 'dairy', 'parve']);
export const dishStatusEnum = pgEnum('dish_status', ['classic', 'discovery', 'archived']);
export const dishSourceEnum = pgEnum('dish_source', ['manual', 'ai', 'import']);
export const opinionEnum = pgEnum('opinion', ['love', 'like', 'dislike']);
export const weekStatusEnum = pgEnum('week_status', ['preview', 'open', 'locked']);
export const slotEnum = pgEnum('slot', ['lunch', 'dinner']);
export const slotKindEnum = pgEnum('slot_kind', ['normal', 'quick', 'shabbat', 'keeps_warm', 'simple']);
export const voteEnum = pgEnum('vote_value', ['up', 'down']);
export const commentKindEnum = pgEnum('comment_kind', ['comment', 'suggestion']);
export const activityKindEnum = pgEnum('activity_kind', ['vote', 'comment', 'suggestion', 'absence', 'dish_changed', 'menu_redone']);

export type NotifyPrefs = {
  menuReady: boolean;
  reminder: boolean;
  tonight: boolean;
  discovery: boolean;
  boss: boolean;
  menuChanges: boolean;
};
export const DEFAULT_NOTIFY_PREFS: NotifyPrefs = {
  menuReady: true,
  reminder: true,
  tonight: true,
  discovery: true,
  boss: true,
  menuChanges: true,
};

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const emptyTextArray = sql`'{}'::text[]`;

export const members = pgTable('members', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  role: roleEnum('role').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  color: text('color').notNull(),
  notifyPrefs: jsonb('notify_prefs').$type<NotifyPrefs>().notNull().default(DEFAULT_NOTIFY_PREFS),
  createdAt: createdAt(),
});

export const dishes = pgTable(
  'dishes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    photoUrl: text('photo_url'),
    recipeUrl: text('recipe_url'),
    prepMinutes: integer('prep_minutes').notNull(),
    kosherCategory: kosherCategoryEnum('kosher_category').notNull(),
    ingredients: text('ingredients').array().notNull().default(emptyTextArray),
    tags: text('tags').array().notNull().default(emptyTextArray),
    status: dishStatusEnum('status').notNull(),
    source: dishSourceEnum('source').notNull(),
    adaptationNote: text('adaptation_note'),
    /** Not described by the AI (it was down): kept out of planning until a boss checks it. */
    needsReview: boolean('needs_review').notNull().default(false),
    createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
    firstEatenOn: date('first_eaten_on'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('dishes_name_lower_idx').on(sql`lower(${t.name})`)],
);

export const dishOpinions = pgTable(
  'dish_opinions',
  {
    memberId: uuid('member_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
    dishId: uuid('dish_id').notNull().references(() => dishes.id, { onDelete: 'cascade' }),
    value: opinionEnum('value').notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.dishId] })],
);

export const weeks = pgTable('weeks', {
  id: uuid('id').primaryKey().defaultRandom(),
  startDate: date('start_date').notNull().unique(),
  status: weekStatusEnum('status').notNull(),
  deadlineAt: timestamp('deadline_at', { withTimezone: true }).notNull(),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  lockedBy: uuid('locked_by').references(() => members.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

export const meals = pgTable(
  'meals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    weekId: uuid('week_id').notNull().references(() => weeks.id, { onDelete: 'cascade' }),
    date: date('date').notNull(),
    slot: slotEnum('slot').notNull(),
    kind: slotKindEnum('kind').notNull(),
    dishId: uuid('dish_id').references(() => dishes.id, { onDelete: 'set null' }),
    emptyReason: text('empty_reason'),
    alternativeDishId: uuid('alternative_dish_id').references(() => dishes.id, { onDelete: 'set null' }),
    alternativeReason: text('alternative_reason'),
    changedAt: timestamp('changed_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('meals_week_date_slot_idx').on(t.weekId, t.date, t.slot)],
);

export const votes = pgTable(
  'votes',
  {
    mealId: uuid('meal_id').notNull().references(() => meals.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
    value: voteEnum('value').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.mealId, t.memberId] })],
);

export const comments = pgTable('comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  mealId: uuid('meal_id').notNull().references(() => meals.id, { onDelete: 'cascade' }),
  memberId: uuid('member_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
  kind: commentKindEnum('kind').notNull(),
  text: text('text').notNull(),
  createdAt: createdAt(),
});

export const absences = pgTable(
  'absences',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    memberId: uuid('member_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
    date: date('date').notNull(),
    slot: slotEnum('slot'),
    note: text('note'),
  },
  (t) => [unique('absences_member_date_slot_uq').on(t.memberId, t.date, t.slot).nullsNotDistinct()],
);

export const busyEvenings = pgTable('busy_evenings', {
  date: date('date').primaryKey(),
  note: text('note'),
  createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
});

export const discoveryFeedback = pgTable(
  'discovery_feedback',
  {
    dishId: uuid('dish_id').notNull().references(() => dishes.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
    keep: boolean('keep').notNull(),
  },
  (t) => [primaryKey({ columns: [t.dishId, t.memberId] })],
);

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  memberId: uuid('member_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: createdAt(),
});

export const notificationLog = pgTable('notification_log', {
  key: text('key').primaryKey(),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable(
  'settings',
  {
    id: integer('id').primaryKey().default(1),
    data: jsonb('data').notNull(),
  },
  (t) => [check('settings_singleton', sql`${t.id} = 1`)],
);

/** "Pour le prochain menu": notes from anyone, read by the AI, attached to a week once a draft uses them. */
export const weekNotes = pgTable('week_notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  authorId: uuid('author_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  createdAt: createdAt(),
  weekId: uuid('week_id').references(() => weeks.id, { onDelete: 'cascade' }),
});

/** "Nos habitudes": a standing instruction (and optional pinned dish) for one weekday slot. */
export const habits = pgTable(
  'habits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    weekday: text('weekday').notNull(),
    slot: slotEnum('slot').notNull(),
    text: text('text').notNull().default(''),
    pinnedDishId: uuid('pinned_dish_id').references(() => dishes.id, { onDelete: 'set null' }),
    createdBy: uuid('created_by').references(() => members.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('habits_weekday_slot_uq').on(t.weekday, t.slot)],
);

/** Everything members do that others should hear about, sent later as one summary per burst. */
export const activityEvents = pgTable(
  'activity_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
    kind: activityKindEnum('kind').notNull(),
    weekId: uuid('week_id').references(() => weeks.id, { onDelete: 'cascade' }),
    mealId: uuid('meal_id').references(() => meals.id, { onDelete: 'set null' }),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    summarizedAt: timestamp('summarized_at', { withTimezone: true }),
  },
  (t) => [index('activity_events_pending_idx').on(t.summarizedAt, t.actorId)],
);

export type Member = typeof members.$inferSelect;
export type Dish = typeof dishes.$inferSelect;
export type NewDish = typeof dishes.$inferInsert;
export type Week = typeof weeks.$inferSelect;
export type Meal = typeof meals.$inferSelect;
export type WeekNote = typeof weekNotes.$inferSelect;
export type Habit = typeof habits.$inferSelect;
export type ActivityEvent = typeof activityEvents.$inferSelect;
