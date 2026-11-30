import { dayNameFr } from './format';
import type { Slot } from './types';

/** One thing a member did, with names already resolved, as read back from the activity journal. */
export type ActivityItem =
  | { kind: 'vote'; mealId: string; dishName: string; value: 'up' | 'down' | null; at: Date }
  | { kind: 'comment' | 'suggestion'; mealId: string; dishName: string; text: string; at: Date }
  | { kind: 'absence'; date: string; slot: Slot | null; absent: boolean; at: Date }
  | { kind: 'dish_changed'; mealId: string; date: string; slot: Slot; from: string | null; to: string | null; at: Date }
  | { kind: 'menu_redone'; at: Date };

export interface SummaryMessage {
  audience: 'reactions' | 'changes';
  title: string;
  body: string;
  url: string;
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

function reactionsMessage(actorName: string, items: ActivityItem[]): SummaryMessage | null {
  const lastVote = new Map<string, 'up' | 'down' | null>();
  for (const i of items) if (i.kind === 'vote') lastVote.set(i.mealId, i.value);
  const up = [...lastVote.values()].filter((v) => v === 'up').length;
  const down = [...lastVote.values()].filter((v) => v === 'down').length;
  const comments = items.filter((i) => i.kind === 'comment');
  const suggestions = items.filter((i) => i.kind === 'suggestion');
  // Absences in their final state: declared then cancelled in the same burst is not reported.
  const lastAbsence = new Map<string, boolean>();
  for (const i of items) if (i.kind === 'absence') lastAbsence.set(`${i.date}|${i.slot}`, i.absent);
  const absences = [...lastAbsence.values()].filter(Boolean).length;

  const alone = up + down + absences === 0 && comments.length + suggestions.length === 1;
  if (alone) {
    const [only] = [...comments, ...suggestions] as Extract<ActivityItem, { kind: 'comment' | 'suggestion' }>[];
    return only.kind === 'comment'
      ? { audience: 'reactions', title: `${actorName} a commenté ${only.dishName}`, body: `« ${only.text} »`, url: '/chef' }
      : { audience: 'reactions', title: `${actorName} propose « ${only.text} »`, body: `pour ${only.dishName}`, url: '/chef' };
  }

  const parts = [
    up ? `${up} 👍` : '',
    down ? `${down} 👎` : '',
    comments.length ? plural(comments.length, 'commentaire') : '',
    suggestions.length ? plural(suggestions.length, 'suggestion') : '',
    absences ? `absent·e ${absences} fois` : '',
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return { audience: 'reactions', title: `${actorName} a donné son avis`, body: parts.join(', '), url: '/chef' };
}

function changesMessage(items: ActivityItem[]): SummaryMessage | null {
  const perMeal = new Map<string, { date: string; slot: Slot; from: string | null; to: string | null }>();
  for (const i of [...items].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    if (i.kind !== 'dish_changed') continue;
    const seen = perMeal.get(i.mealId);
    perMeal.set(i.mealId, { date: i.date, slot: i.slot, from: seen ? seen.from : i.from, to: i.to });
  }
  const lines = [...perMeal.values()]
    .filter((c) => c.from !== c.to)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.slot === 'lunch' ? -1 : 1))
    .map((c) => `${dayNameFr(c.date)}${c.slot === 'lunch' ? ' midi' : ''} → ${c.to ?? 'Pas de repas'}`);
  const redone = items.some((i) => i.kind === 'menu_redone');
  const parts = [...(redone ? ['Le menu a été refait'] : []), ...lines];
  if (parts.length === 0) return null;
  return { audience: 'changes', title: 'Menu modifié', body: parts.join(', '), url: '/semaine' };
}

/** One burst of a member's activity → at most one "reactions" message and one "changes" message. */
export function summarize(actorName: string, items: ActivityItem[]): SummaryMessage[] {
  return [reactionsMessage(actorName, items), changesMessage(items)].filter((m): m is SummaryMessage => m !== null);
}

/**
 * Reactions go to the parents; menu changes go to everyone. Never to the actor themself, and a draft
 * still in preview (the kids can't see it yet) only concerns the parents.
 */
export function recipientsFor(
  audience: SummaryMessage['audience'],
  actor: { id: string; role: 'boss' | 'member' },
  members: { id: string; role: 'boss' | 'member' }[],
  weekStatus: 'preview' | 'open' | 'locked' | null,
): string[] {
  const bossesOnly = audience === 'reactions' || weekStatus === 'preview';
  return members.filter((m) => m.id !== actor.id && (!bossesOnly || m.role === 'boss')).map((m) => m.id);
}
