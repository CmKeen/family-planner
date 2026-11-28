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

  it('accepts kosher substitutes of forbidden charcuterie', () => {
    for (const ing of ['lardons de dinde', 'jambon de dinde', 'bacon de boeuf', 'chorizo de volaille', 'saucisson de bœuf']) {
      expect(checkKosher(dish({ kosherCategory: 'meat', ingredients: [ing] }), rules).ok, ing).toBe(true);
    }
    expect(checkKosher(dish({ kosherCategory: 'meat', ingredients: ['lardons fumés'] }), rules).ok).toBe(false);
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
  it('shabbat dinner accepts meat, fish or dairy (the family eats salmon on Friday nights)', () => {
    expect(mealCompatible('dairy', 'shabbat')).toBe(true);
    expect(mealCompatible('parve', 'shabbat')).toBe(true);
    expect(mealCompatible('meat', 'shabbat')).toBe(true);
    expect(mealCompatible('dairy', 'normal')).toBe(true);
  });
});

describe('substitutes are scoped to the qualified word', () => {
  it('still flags a forbidden item next to a kosher substitute', () => {
    const r = checkKosher(
      { name: 'Pâtes aux lardons de dinde et crevettes', ingredients: [], kosherCategory: 'meat', tags: [] },
      { forbiddenIngredients: DEFAULT_FORBIDDEN_INGREDIENTS, forbidFishWithMeat: false },
    );
    expect(r.ok).toBe(false);
  });
});
