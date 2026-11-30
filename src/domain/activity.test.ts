import { describe, expect, it } from 'vitest';
import { recipientsFor, summarize, type ActivityItem } from './activity';

const t = (min: number) => new Date(Date.UTC(2026, 11, 5, 10, min));
const vote = (mealId: string, value: 'up' | 'down' | null, min: number): ActivityItem => ({ kind: 'vote', mealId, dishName: `Plat ${mealId}`, value, at: t(min) });

describe('summarize', () => {
  it('vote flips keep the last value; removed votes vanish', () => {
    const msgs = summarize('Emma', [vote('a', 'up', 1), vote('a', 'down', 2), vote('b', 'up', 3), vote('b', null, 4), vote('c', 'up', 5)]);
    expect(msgs).toEqual([{ audience: 'reactions', title: 'Emma a donné son avis', body: '1 👍, 1 👎', url: '/chef' }]);
  });

  it('five comments in one session make one message', () => {
    const items: ActivityItem[] = Array.from({ length: 5 }, (_, i) => ({
      kind: 'comment',
      mealId: `m${i}`,
      dishName: 'Lasagnes',
      text: `avis ${i}`,
      at: t(i),
    }));
    const msgs = summarize('Emma', items);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ audience: 'reactions', title: 'Emma a donné son avis', body: '5 commentaires' });
  });

  it('a single late comment is spelled out', () => {
    const msgs = summarize('Emma', [{ kind: 'comment', mealId: 'm', dishName: 'Lasagnes', text: 'pas encore des pâtes 😩', at: t(1) }]);
    expect(msgs).toEqual([
      { audience: 'reactions', title: 'Emma a commenté Lasagnes', body: '« pas encore des pâtes 😩 »', url: '/chef' },
    ]);
  });

  it('a single suggestion is spelled out', () => {
    const msgs = summarize('Léo', [{ kind: 'suggestion', mealId: 'm', dishName: 'Lasagnes', text: 'des burgers', at: t(1) }]);
    expect(msgs[0]).toMatchObject({ title: 'Léo propose « des burgers »', body: 'pour Lasagnes' });
  });

  it('change undone cancels out', () => {
    const items: ActivityItem[] = [
      { kind: 'dish_changed', mealId: 'm', date: '2026-12-08', slot: 'dinner', from: 'Salade', to: 'Shakshuka', at: t(1) },
      { kind: 'dish_changed', mealId: 'm', date: '2026-12-08', slot: 'dinner', from: 'Shakshuka', to: 'Salade', at: t(2) },
    ];
    expect(summarize('Maman', items)).toEqual([]);
  });

  it('changes list each meal once with day names', () => {
    const items: ActivityItem[] = [
      { kind: 'dish_changed', mealId: 'j', date: '2026-12-10', slot: 'dinner', from: 'Tacos', to: 'Pizza', at: t(3) },
      { kind: 'dish_changed', mealId: 'm', date: '2026-12-08', slot: 'dinner', from: 'Salade', to: 'Shakshuka', at: t(1) },
      { kind: 'dish_changed', mealId: 'm', date: '2026-12-08', slot: 'dinner', from: 'Shakshuka', to: 'Poulet rôti', at: t(2) },
      { kind: 'dish_changed', mealId: 'w', date: '2026-12-09', slot: 'lunch', from: 'Quiche', to: null, at: t(4) },
    ];
    expect(summarize('Maman', items)).toEqual([
      { audience: 'changes', title: 'Menu modifié', body: 'mardi → Poulet rôti, mercredi midi → Pas de repas, jeudi → Pizza', url: '/semaine' },
    ]);
  });

  it('a boss who reacts and changes dishes gets two messages', () => {
    const items: ActivityItem[] = [
      vote('a', 'up', 1),
      { kind: 'dish_changed', mealId: 'm', date: '2026-12-08', slot: 'dinner', from: 'Salade', to: 'Pizza', at: t(2) },
    ];
    expect(summarize('Papa', items).map((m) => m.audience)).toEqual(['reactions', 'changes']);
  });

  it('a redone menu is announced', () => {
    expect(summarize('Maman', [{ kind: 'menu_redone', at: t(1) }])).toEqual([
      { audience: 'changes', title: 'Menu modifié', body: 'Le menu a été refait', url: '/semaine' },
    ]);
  });

  it('absences are counted', () => {
    const msgs = summarize('Léo', [
      { kind: 'absence', date: '2026-12-08', slot: 'dinner', absent: true, at: t(1) },
      { kind: 'absence', date: '2026-12-09', slot: null, absent: true, at: t(2) },
      vote('a', 'down', 3),
    ]);
    expect(msgs[0].body).toBe('1 👎, absent·e 2 fois');
  });
});

describe('recipientsFor', () => {
  const members = [
    { id: 'mum', role: 'boss' as const },
    { id: 'dad', role: 'boss' as const },
    { id: 'kid1', role: 'member' as const },
    { id: 'kid2', role: 'member' as const },
  ];

  it('reactions go to bosses but not the actor', () => {
    expect(recipientsFor('reactions', members[2], members, 'open')).toEqual(['mum', 'dad']);
    expect(recipientsFor('reactions', members[0], members, 'open')).toEqual(['dad']);
  });

  it('changes go to everyone but the actor', () => {
    expect(recipientsFor('changes', members[0], members, 'locked')).toEqual(['dad', 'kid1', 'kid2']);
  });

  it('dish change on a preview week goes to bosses only', () => {
    expect(recipientsFor('changes', members[0], members, 'preview')).toEqual(['dad']);
  });
});

describe('absences in their final state', () => {
  const abs = (absent: boolean, min: number, date = '2026-12-08'): ActivityItem => ({ kind: 'absence', date, slot: 'dinner', absent, at: t(min) });

  it('absent, present, absent again counts once', () => {
    expect(summarize('Léo', [abs(true, 1), abs(false, 2), abs(true, 3)])[0].body).toBe('absent·e 1 fois');
  });

  it('an absence cancelled in the same burst is not reported', () => {
    expect(summarize('Léo', [abs(true, 1), abs(false, 2)])).toEqual([]);
  });
});
