import { z } from 'zod';
import { DISH_TAGS } from '@/domain/types';

const knownTags = new Set<string>(DISH_TAGS);

export const PlanResponseSchema = z.object({
  meals: z.array(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      slot: z.enum(['lunch', 'dinner']),
      dishId: z.string().nullable(),
      emptyReason: z.string().optional(),
    }),
  ),
});

export const EnrichmentSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(''),
  ingredients: z.array(z.string()).default([]),
  kosherCategory: z.enum(['meat', 'dairy', 'parve']),
  tags: z
    .array(z.string())
    .default([])
    .transform((tags) => tags.filter((t) => knownTags.has(t))),
  prepMinutes: z.coerce.number().int().min(5).max(600),
  adaptation: z
    .object({ changed: z.boolean(), note: z.string().nullable().default(null) })
    .default({ changed: false, note: null }),
  rejected: z.object({ reason: z.string() }).nullable().default(null),
  photoQuery: z.string().optional(),
});

export const AlternativeResponseSchema = z.object({
  dishId: z.string().nullable(),
  reason: z.string().default(''),
});

export const DiscoveriesResponseSchema = z.object({
  dishes: z.array(EnrichmentSchema),
});
