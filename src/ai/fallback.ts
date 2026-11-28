import { checkKosher, describeViolation, type KosherRules } from '@/domain/kosher';
import { planWeek, suggestAlternativeFallback, type PlanInput } from '@/domain/planner';
import type { AlternativeRequest, DishEnrichment } from './provider';

export function fallbackPlan(input: PlanInput) {
  return planWeek(input);
}

/** Without AI we can't describe the dish; keep it for manual review unless its name is clearly not kosher. */
export function fallbackEnrichment(name: string, rules: KosherRules): DishEnrichment {
  const check = checkKosher({ name, ingredients: [], kosherCategory: 'parve', tags: [] }, rules);
  return {
    name,
    description: '',
    ingredients: [],
    kosherCategory: 'parve',
    tags: [],
    prepMinutes: 45,
    adaptation: { changed: false, note: null },
    rejected: check.ok ? null : { reason: check.violations.map(describeViolation).join(' · ') },
    needsReview: true,
  };
}

export function fallbackAlternative(input: AlternativeRequest) {
  const dishId = suggestAlternativeFallback(input);
  return {
    dishId,
    reason: dishId ? 'Proposé selon les goûts de chacun' : 'Aucune autre idée dans le catalogue pour ce repas',
    source: 'fallback' as const,
  };
}
