import { checkKosher, describeViolation, type KosherRules } from '@/domain/kosher';
import { fitsSlot, pinsFor, validatePlan, type PlanAssignment } from '@/domain/planner';
import type { Settings } from '@/domain/settings';
import { env } from '@/lib/env';
import { log } from '@/lib/log';
import { deepseekClient } from './deepseek';
import { fallbackAlternative, fallbackEnrichment, fallbackPlan } from './fallback';
import { geminiClient } from './gemini';
import { alternativePrompts, discoveryPrompts, enrichPrompts, planPrompts } from './prompts';
import { TIMEOUT, withTimeout, type Ai, type DishEnrichment, type LlmClient } from './provider';
import { AlternativeResponseSchema, DiscoveriesResponseSchema, EnrichmentSchema, PlanResponseSchema } from './schemas';

export type { Ai, DishEnrichment, LlmClient } from './provider';

/** Re-checks an AI enrichment against the kosher rules: the AI's own claims are never trusted. */
function vetEnrichment(e: DishEnrichment, rules: KosherRules): DishEnrichment {
  if (e.rejected) return e;
  const check = checkKosher(e, rules);
  if (check.ok) return e;
  return { ...e, rejected: { reason: check.violations.map(describeViolation).join(' · ') } };
}

export function createAi(client: LlmClient | null, memberNames: Record<string, string> = {}): Ai {
  async function ask<T>(
    what: string,
    prompts: { system: string; user: string },
    timeoutMs: number,
    parse: (raw: unknown) => T,
  ): Promise<T | null> {
    if (!client) return null;
    try {
      const raw = await withTimeout(client.completeJson(prompts.system, prompts.user, timeoutMs), timeoutMs);
      return parse(raw);
    } catch (error) {
      log.warn('AI call failed, using fallback', { what, error: String(error) });
      return null;
    }
  }

  return {
    async planWeek(input) {
      const plan = await ask('planWeek', planPrompts(input, memberNames), TIMEOUT.plan, (raw) => {
        const pins = pinsFor(input.slots, input.guidance?.habits ?? [], input.catalog);
        // Habits' pinned dishes win over whatever the AI put there.
        const meals: PlanAssignment[] = PlanResponseSchema.parse(raw).meals.map((m) => {
          const pinned = pins.get(`${m.date}|${m.slot}`);
          return pinned ? { date: m.date, slot: m.slot, dishId: pinned } : m;
        });
        const check = validatePlan(input, meals);
        if (!check.ok) throw new Error(`invalid plan: ${check.errors.join('; ')}`);
        return meals;
      });
      return plan ? { plan, source: 'ai' } : { plan: fallbackPlan(input), source: 'fallback' };
    },

    async enrichDish(name, rules, context) {
      const result = await ask('enrichDish', enrichPrompts(name, rules, context?.sourceText), TIMEOUT.other, (raw) =>
        vetEnrichment(EnrichmentSchema.parse(raw), rules),
      );
      return result ?? fallbackEnrichment(name, rules);
    },

    async suggestAlternative(input) {
      const target = input.slots.find((s) => s.date === input.date && s.slot === input.slot);
      const result = await ask('suggestAlternative', alternativePrompts(input, memberNames), TIMEOUT.other, (raw) => {
        const r = AlternativeResponseSchema.parse(raw);
        const dish = input.catalog.find((c) => c.id === r.dishId);
        if (!dish || !target || input.excludeDishIds.includes(dish.id) || !fitsSlot(dish, target)) {
          throw new Error(`invalid alternative: ${r.dishId}`);
        }
        return { dishId: dish.id, reason: r.reason, source: 'ai' as const };
      });
      return result ?? fallbackAlternative(input);
    },

    async suggestDiscoveries({ catalog, count, rules }) {
      const result = await ask('suggestDiscoveries', discoveryPrompts(catalog, count, rules), TIMEOUT.other, (raw) =>
        DiscoveriesResponseSchema.parse(raw).dishes.map((d) => vetEnrichment(d, rules)),
      );
      return result ?? [];
    },
  };
}

/** The configured AI: DeepSeek or Gemini when a key is present, otherwise the rule-based fallback. */
export function getAi(settings: Settings, memberNames: Record<string, string> = {}): Ai {
  const e = env();
  let client: LlmClient | null = null;
  if (settings.aiProvider === 'deepseek' && e.DEEPSEEK_API_KEY) client = deepseekClient(e.DEEPSEEK_API_KEY);
  if (settings.aiProvider === 'gemini' && e.GEMINI_API_KEY) client = geminiClient(e.GEMINI_API_KEY);
  return createAi(client, memberNames);
}
