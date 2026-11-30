import { asc, inArray, isNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { activityEvents, dishes, meals, members, weeks, type ActivityEvent } from '@/db/schema';
import { recipientsFor, summarize, type ActivityItem } from '@/domain/activity';
import type { Slot } from '@/domain/types';
import { claim } from './notifications';
import { notify, webPushSender, type Sender } from './push';

export type ActivityKind = ActivityEvent['kind'];

/** How long a member must be quiet before their burst of activity is summarised. */
export const QUIET_MS = 15 * 60 * 1000;

export async function recordActivity(
  db: Db,
  e: { actorId: string; kind: ActivityKind; weekId?: string | null; mealId?: string | null; payload?: Record<string, unknown>; at?: Date },
): Promise<void> {
  await db.insert(activityEvents).values({
    actorId: e.actorId,
    kind: e.kind,
    weekId: e.weekId ?? null,
    mealId: e.mealId ?? null,
    payload: e.payload ?? {},
    createdAt: e.at ?? new Date(),
  });
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Journal rows → items with names resolved now. Rows about a meal that no longer exists are dropped. */
async function toItems(db: Db, rows: ActivityEvent[]): Promise<ActivityItem[]> {
  const mealIds = [...new Set(rows.map((r) => r.mealId).filter((x): x is string => !!x))];
  const mealRows = mealIds.length ? await db.select().from(meals).where(inArray(meals.id, mealIds)) : [];
  const dishIds = new Set<string>();
  for (const m of mealRows) if (m.dishId) dishIds.add(m.dishId);
  for (const r of rows) {
    for (const k of ['fromDishId', 'toDishId']) {
      const id = str(r.payload[k]);
      if (id) dishIds.add(id);
    }
  }
  const dishRows = dishIds.size ? await db.select().from(dishes).where(inArray(dishes.id, [...dishIds])) : [];
  const dishName = (id: string | null) => (id ? (dishRows.find((d) => d.id === id)?.name ?? null) : null);
  const mealDish = (mealId: string | null) => {
    const meal = mealRows.find((m) => m.id === mealId);
    return meal ? (dishName(meal.dishId) ?? 'Pas de repas') : null;
  };

  const items: ActivityItem[] = [];
  for (const r of rows) {
    const at = r.createdAt;
    switch (r.kind) {
      case 'vote': {
        const name = mealDish(r.mealId);
        const value = r.payload.value === 'up' || r.payload.value === 'down' ? r.payload.value : null;
        if (name && r.mealId) items.push({ kind: 'vote', mealId: r.mealId, dishName: name, value, at });
        break;
      }
      case 'comment':
      case 'suggestion': {
        const name = mealDish(r.mealId);
        if (name && r.mealId) items.push({ kind: r.kind, mealId: r.mealId, dishName: name, text: str(r.payload.text) ?? '', at });
        break;
      }
      case 'absence':
        items.push({ kind: 'absence', date: str(r.payload.date) ?? '', slot: (str(r.payload.slot) as Slot | null) ?? null, at });
        break;
      case 'dish_changed':
        if (r.mealId) {
          items.push({
            kind: 'dish_changed',
            mealId: r.mealId,
            date: str(r.payload.date) ?? '',
            slot: (str(r.payload.slot) as Slot) ?? 'dinner',
            from: dishName(str(r.payload.fromDishId)),
            to: dishName(str(r.payload.toDishId)),
            at,
          });
        }
        break;
      case 'menu_redone':
        items.push({ kind: 'menu_redone', at });
        break;
    }
  }
  return items;
}

const isChange = (r: ActivityEvent) => r.kind === 'dish_changed' || r.kind === 'menu_redone';

/**
 * Tick step: for each member who has been quiet for 15 minutes, one summary of what they did, to the
 * right people (parents for reactions, the family for menu changes). Returns one action key per member.
 */
export async function sendActivitySummaries(db: Db, now: Date, sender: Sender = webPushSender): Promise<string[]> {
  const pending = await db.select().from(activityEvents).where(isNull(activityEvents.summarizedAt)).orderBy(asc(activityEvents.createdAt));
  if (pending.length === 0) return [];
  const family = await db.select().from(members);
  const weekIds = [...new Set(pending.map((r) => r.weekId).filter((x): x is string => !!x))];
  const weekRows = weekIds.length ? await db.select().from(weeks).where(inArray(weeks.id, weekIds)) : [];
  const previewWeeks = new Set(weekRows.filter((w) => w.status === 'preview').map((w) => w.id));

  const actions: string[] = [];
  for (const actorId of new Set(pending.map((r) => r.actorId))) {
    const rows = pending.filter((r) => r.actorId === actorId);
    const latest = rows[rows.length - 1];
    if (now.getTime() - latest.createdAt.getTime() < QUIET_MS) continue;
    if (!(await claim(db, `activity:${actorId}:${latest.id}`))) continue;
    const actor = family.find((m) => m.id === actorId);
    if (actor) {
      // Changes to a draft still in preview only concern the parents: summarised on their own.
      const inPreview = (r: ActivityEvent) => isChange(r) && !!r.weekId && previewWeeks.has(r.weekId);
      const groups: [ActivityEvent[], 'preview' | 'open'][] = [
        [rows.filter((r) => !inPreview(r)), 'open'],
        [rows.filter(inPreview), 'preview'],
      ];
      for (const [groupRows, status] of groups) {
        if (groupRows.length === 0) continue;
        for (const msg of summarize(actor.name, await toItems(db, groupRows))) {
          await notify(
            db,
            recipientsFor(msg.audience, actor, family, status),
            msg.audience === 'reactions' ? 'boss' : 'menuChanges',
            { title: msg.title, body: msg.body, url: msg.url },
            sender,
          );
        }
      }
    }
    await db
      .update(activityEvents)
      .set({ summarizedAt: now })
      .where(inArray(activityEvents.id, rows.map((r) => r.id)));
    actions.push(`activity:${actorId}`);
  }
  return actions;
}
