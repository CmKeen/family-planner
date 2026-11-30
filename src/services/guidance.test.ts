import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '@/db/test-db';
import type { Db } from '@/db/client';
import { seedCatalog, seedFamily, type Family } from './fixtures';
import { ForbiddenError } from './identity';
import { addNote, deleteNote, listHabits, listPendingNotes, loadGuidance, NoteError, saveHabit } from './guidance';

let db: Db;
let fam: Family;

beforeEach(async () => {
  db = await createTestDb();
  fam = await seedFamily(db);
});

describe('notes', () => {
  it('addNote trims, caps at 300 and refuses empty text', async () => {
    const n = await addNote(db, fam.kid1.id, `  ${'a'.repeat(400)}  `);
    expect(n.text).toHaveLength(300);
    await expect(addNote(db, fam.kid1.id, '   ')).rejects.toBeInstanceOf(NoteError);
    expect(await listPendingNotes(db)).toHaveLength(1);
  });

  it("kid cannot delete another member's note; boss can", async () => {
    const n = await addNote(db, fam.kid2.id, 'des burgers !');
    await expect(deleteNote(db, n.id, fam.kid1)).rejects.toBeInstanceOf(ForbiddenError);
    await deleteNote(db, n.id, fam.mum);
    expect(await listPendingNotes(db)).toEqual([]);
  });

  it('author can delete their own note', async () => {
    const n = await addNote(db, fam.kid2.id, 'des burgers !');
    await deleteNote(db, n.id, fam.kid2);
    expect(await listPendingNotes(db)).toEqual([]);
  });
});

describe('habits', () => {
  it('saveHabit upserts per weekday and slot and deletes an empty one', async () => {
    const [restes] = await seedCatalog(db, [['Restes', 'parve', [], 5]]);
    await saveHabit(db, { weekday: 'thu', slot: 'dinner', text: 'Soirée fun', pinnedDishId: null }, fam.mum.id);
    await saveHabit(db, { weekday: 'thu', slot: 'dinner', text: 'Pizza ou pâtes', pinnedDishId: null }, fam.dad.id);
    await saveHabit(db, { weekday: 'sun', slot: 'dinner', text: '', pinnedDishId: restes.id }, fam.mum.id);
    let all = await listHabits(db);
    expect(all.map((h) => [h.weekday, h.slot, h.text, h.pinnedDishId])).toEqual(
      expect.arrayContaining([
        ['thu', 'dinner', 'Pizza ou pâtes', null],
        ['sun', 'dinner', '', restes.id],
      ]),
    );
    expect(all).toHaveLength(2);
    await saveHabit(db, { weekday: 'thu', slot: 'dinner', text: '  ', pinnedDishId: null }, fam.mum.id);
    all = await listHabits(db);
    expect(all.map((h) => h.weekday)).toEqual(['sun']);
  });
});

describe('loadGuidance', () => {
  it('loadGuidance marks parent notes as boss and kid notes as member', async () => {
    await addNote(db, fam.mum.id, 'J’ai du poulet à finir');
    await addNote(db, fam.kid2.id, 'des burgers !');
    const g = await loadGuidance(db, null);
    expect(g.notes).toEqual([
      { author: 'Maman', role: 'boss', text: 'J’ai du poulet à finir' },
      { author: 'Emma', role: 'member', text: 'des burgers !' },
    ]);
    expect(g.habits).toEqual([]);
  });
});
