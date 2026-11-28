import type { KosherRules } from '@/domain/kosher';
import type { CatalogDish, PlanAssignment, PlanInput } from '@/domain/planner';
import type { KosherCategory, Slot } from '@/domain/types';

/** Minimal LLM interface: send a system + user prompt, get parsed JSON back. */
export interface LlmClient {
  completeJson(system: string, user: string, timeoutMs: number): Promise<unknown>;
}

export interface DishEnrichment {
  name: string;
  description: string;
  ingredients: string[];
  kosherCategory: KosherCategory;
  tags: string[];
  prepMinutes: number;
  adaptation: { changed: boolean; note: string | null };
  rejected: { reason: string } | null;
  /** True when the dish could not be described (no AI): a boss must check it before it is planned. */
  needsReview?: boolean;
  /** Short English description used to search a photo ("salmon cauliflower gratin"). */
  photoQuery?: string;
}

export type AlternativeRequest = PlanInput & {
  date: string;
  slot: Slot;
  excludeDishIds: string[];
  reasons: string[];
};

export interface Ai {
  planWeek(input: PlanInput): Promise<{ plan: PlanAssignment[]; source: 'ai' | 'fallback' }>;
  enrichDish(name: string, rules: KosherRules, context?: { sourceText?: string }): Promise<DishEnrichment>;
  suggestAlternative(input: AlternativeRequest): Promise<{ dishId: string | null; reason: string; source: 'ai' | 'fallback' }>;
  suggestDiscoveries(input: { catalog: CatalogDish[]; count: number; rules: KosherRules }): Promise<DishEnrichment[]>;
}

export const TIMEOUT = { plan: 20_000, other: 15_000 } as const;

export class TimeoutError extends Error {}

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(`AI timeout after ${ms}ms`)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}
