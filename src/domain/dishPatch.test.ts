import { describe, expect, it } from 'vitest';
import { parseDishPatch } from './dishPatch';

describe('parseDishPatch', () => {
  it('keeps the editable fields, trimmed', () => {
    expect(
      parseDishPatch({ name: '  Gratin de saumon ', description: ' Fondant ', recipeUrl: 'https://www.marmiton.org/x', prepMinutes: 40 }),
    ).toEqual({ ok: true, patch: { name: 'Gratin de saumon', description: 'Fondant', recipeUrl: 'https://www.marmiton.org/x', prepMinutes: 40 } });
  });

  it('drops fields that are not editable', () => {
    const r = parseDishPatch({ name: 'X', status: 'archived', createdBy: 'someone' });
    expect(r).toEqual({ ok: true, patch: { name: 'X' } });
  });

  it('turns an empty link into no link and refuses non-web links', () => {
    expect(parseDishPatch({ recipeUrl: '' })).toEqual({ ok: true, patch: { recipeUrl: null } });
    expect(parseDishPatch({ photoUrl: 'javascript:alert(1)' }).ok).toBe(false);
  });

  it('refuses an empty name', () => {
    const r = parseDishPatch({ name: '   ' });
    expect(r.ok).toBe(false);
  });
});
