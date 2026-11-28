import { z } from 'zod';
import { DISH_TAGS } from './types';

const webUrl = z
  .string()
  .trim()
  .transform((s) => (s === '' ? null : s))
  .refine((s) => s === null || /^https?:\/\//i.test(s), 'Le lien doit commencer par http:// ou https://')
  .nullable();

/** What a parent may change on a dish by hand. Anything else in the input is ignored. */
export const DishPatchSchema = z
  .object({
    name: z.string().trim().min(1, 'Le nom ne peut pas être vide').max(80),
    description: z.string().trim().max(400),
    recipeUrl: webUrl,
    photoUrl: webUrl,
    prepMinutes: z.number().int().min(5).max(600),
    kosherCategory: z.enum(['meat', 'dairy', 'parve']),
    tags: z.array(z.enum(DISH_TAGS)),
    ingredients: z.array(z.string().trim().min(1)).max(40),
  })
  .partial();

export type ValidDishPatch = z.infer<typeof DishPatchSchema>;

export function parseDishPatch(input: unknown): { ok: true; patch: ValidDishPatch } | { ok: false; error: string } {
  const r = DishPatchSchema.safeParse(input);
  return r.success ? { ok: true, patch: r.data } : { ok: false, error: r.error.issues[0]?.message ?? 'Modification invalide' };
}
