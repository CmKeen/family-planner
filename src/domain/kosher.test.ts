import { describe, expect, it } from 'vitest';
import { checkKosher, DEFAULT_FORBIDDEN_INGREDIENTS, mealCompatible, type DishFacts } from './kosher';

const rules = { forbiddenIngredients: DEFAULT_FORBIDDEN_INGREDIENTS, forbidFishWithMeat: false };
const dish = (over: Partial<DishFacts>): DishFacts => ({
  name: 'Plat',
  ingredients: [],
  kosherCategory: 'parve',
  tags: [],
  ...over,
});

describe('checkKosher', () => {
  it('flags lardons as forbidden', () => {
    const r = checkKosher(dish({ ingredients: ['pâtes', 'lardons', 'crème'], kosherCategory: 'dairy' }), rules);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.violations).toContainEqual({ kind: 'forbidden_ingredient', ingredient: 'lardons' });
  });

  it('matching is accent- and case-insensitive and whole-word', () => {
    expect(checkKosher(dish({ ingredients: ['Crevettes roses'] }), rules).ok).toBe(false);
    expect(checkKosher(dish({ ingredients: ['crème'] }), { ...rules, forbiddenIngredients: ['cre'] }).ok).toBe(true);
    expect(checkKosher(dish({ ingredients: ['cèpes porcini'] }), rules).ok).toBe(true);
    expect(checkKosher(dish({ name: 'Risotto aux CREVETTES' }), rules).ok).toBe(false);
  });

  it('flags meat-dairy mix', () => {
    for (const ing of ['beurre', 'parmesan', 'crème fraîche']) {
      const r = checkKosher(dish({ kosherCategory: 'meat', ingredients: ['boeuf', ing] }), rules);
      expect(r.ok, ing).toBe(false);
      if (!r.ok) expect(r.violations).toContainEqual({ kind: 'meat_dairy_mix' });
    }
  });

  it('poultry counts as meat', () => {
    const r = checkKosher(dish({ kosherCategory: 'meat', name: 'Poulet à la crème', ingredients: ['poulet', 'crème'] }), rules);
    expect(r.ok).toBe(false);
  });

  it('flags meat ingredient in a dish declared dairy', () => {
    const r = checkKosher(dish({ kosherCategory: 'dairy', ingredients: ['poulet', 'fromage'] }), rules);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.violations).toContainEqual({ kind: 'meat_dairy_mix' });
  });

  it('plant cream is fine with meat', () => {
    for (const ing of ['crème végétale', 'crème de coco', 'lait de coco', "lait d'avoine"]) {
      expect(checkKosher(dish({ kosherCategory: 'meat', ingredients: ['poulet', ing] }), rules).ok, ing).toBe(true);
    }
  });

  it('fish with meat allowed by default, blocked when rule on', () => {
    const d = dish({ kosherCategory: 'meat', ingredients: ['boeuf', 'saumon'] });
    expect(checkKosher(d, rules).ok).toBe(true);
    const r = checkKosher(d, { ...rules, forbidFishWithMeat: true });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.violations).toContainEqual({ kind: 'fish_meat_mix' });
  });
});

describe('mealCompatible', () => {
  it('shabbat slot requires meat', () => {
    expect(mealCompatible('dairy', 'shabbat')).toBe(false);
    expect(mealCompatible('parve', 'shabbat')).toBe(false);
    expect(mealCompatible('meat', 'shabbat')).toBe(true);
    expect(mealCompatible('dairy', 'normal')).toBe(true);
  });
});
