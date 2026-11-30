import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { habits, members, weekNotes, type Habit, type Member, type WeekNote } from '@/db/schema';
import type { PlanGuidance } from '@/domain/planner';
import type { Slot, Weekday } from '@/domain/types';
import { WEEKDAYS } from '@/domain/types';
import { ForbiddenError } from './identity';

export class NoteError extends Error {}

const NOTE_MAX = 300;
const HABIT_MAX = 200;

export type NoteWithAuthor = WeekNote & { authorName: string; authorRole: Member['role'] };

/** "Pour le prochain menu": anyone can leave a note; it waits until a draft uses it. */
export async function addNote(db: Db, authorId: string, text: string): Promise<WeekNote> {
  const clean = text.trim().slice(0, NOTE_MAX);
  if (!clean) throw new NoteError('Écris quelque chose');
  const [row] = await db.insert(weekNotes).values({ authorId, text: clean }).returning();
  return row;
}

/** The author can delete their own note; a parent can delete any. */
export async function deleteNote(db: Db, noteId: string, by: Member): Promise<void> {
  const [note] = await db.select().from(weekNotes).where(eq(weekNotes.id, noteId));
  if (!note) return;
  if (note.authorId !== by.id && by.role !== 'boss') throw new ForbiddenError();
  await db.delete(weekNotes).where(eq(weekNotes.id, noteId));
}

async function notesWhere(db: Db, weekId: string | null): Promise<NoteWithAuthor[]> {
  const rows = await db
    .select()
    .from(weekNotes)
    .innerJoin(members, eq(weekNotes.authorId, members.id))
    .where(weekId ? eq(weekNotes.weekId, weekId) : isNull(weekNotes.weekId))
    .orderBy(asc(weekNotes.createdAt));
  return rows.map((r) => ({ ...r.week_notes, authorName: r.members.name, authorRole: r.members.role }));
}

export const listPendingNotes = (db: Db) => notesWhere(db, null);
export const listWeekNotes = (db: Db, weekId: string) => notesWhere(db, weekId);

export async function consumePendingNotes(db: Db, weekId: string): Promise<void> {
  await db.update(weekNotes).set({ weekId }).where(isNull(weekNotes.weekId));
}

export async function listHabits(db: Db): Promise<Habit[]> {
  return db.select().from(habits);
}

/** One habit per weekday slot; a habit with no text and no pinned dish is removed. */
export async function saveHabit(
  db: Db,
  input: { weekday: Weekday; slot: Slot; text: string; pinnedDishId: string | null },
  by: string,
): Promise<void> {
  if (!WEEKDAYS.includes(input.weekday)) throw new Error('Jour inconnu');
  const text = input.text.trim().slice(0, HABIT_MAX);
  const where = and(eq(habits.weekday, input.weekday), eq(habits.slot, input.slot));
  if (!text && !input.pinnedDishId) {
    await db.delete(habits).where(where);
    return;
  }
  await db
    .insert(habits)
    .values({ weekday: input.weekday, slot: input.slot, text, pinnedDishId: input.pinnedDishId, createdBy: by })
    .onConflictDoUpdate({
      target: [habits.weekday, habits.slot],
      set: { text, pinnedDishId: input.pinnedDishId, createdBy: by, updatedAt: new Date() },
    });
}

/** What the planner and the AI read: the week's notes, notes still waiting, and every habit. */
export async function loadGuidance(db: Db, weekId: string | null): Promise<PlanGuidance> {
  const [attached, pending, habitRows] = await Promise.all([
    weekId ? listWeekNotes(db, weekId) : Promise.resolve([]),
    listPendingNotes(db),
    listHabits(db),
  ]);
  return {
    notes: [...attached, ...pending].map((n) => ({ author: n.authorName, role: n.authorRole, text: n.text })),
    habits: habitRows.map((h) => ({ weekday: h.weekday as Weekday, slot: h.slot, text: h.text, pinnedDishId: h.pinnedDishId })),
  };
}
