import type { KosherCategory, SlotKind } from './types';

export type { KosherCategory } from './types';

export interface DishFacts {
  name: string;
  ingredients: string[];
  kosherCategory: KosherCategory;
  tags: string[];
}

export interface KosherRules {
  forbiddenIngredients: string[];
  forbidFishWithMeat: boolean;
}

export type KosherViolation =
  | { kind: 'forbidden_ingredient'; ingredient: string }
  | { kind: 'meat_dairy_mix' }
  | { kind: 'fish_meat_mix' };

export const DEFAULT_FORBIDDEN_INGREDIENTS: string[] = [
  'porc', 'lard', 'lardons', 'bacon', 'jambon', 'chorizo', 'saucisson', 'gélatine de porc',
  'crevette', 'gambas', 'moule', 'huître', 'coquille Saint-Jacques', 'crabe', 'homard',
  'langoustine', 'calamar', 'poulpe', 'seiche', 'écrevisse',
  'anguille', 'poisson-chat', 'silure', 'lotte', 'requin', 'esturgeon', 'espadon',
  'lapin', 'cheval', 'escargot', 'grenouille',
];

const DAIRY_MARKERS = [
  'lait', 'beurre', 'crème', 'fromage', 'parmesan', 'mozzarella', 'gruyère', 'emmental', 'feta',
  'ricotta', 'yaourt', 'mascarpone', 'comté', 'cheddar', 'burrata',
];

/** Qualifiers that turn a dairy-sounding word into a plant-based (parve) product. */
const PLANT_QUALIFIERS = ['végétale', 'végétal', 'de coco', "d'avoine", 'de soja', "d'amande", 'de riz', 'de cacahuète', 'de cacahuete'];

/** "lardons de dinde", "bacon de bœuf"…: kosher versions of otherwise forbidden charcuterie. */
const KOSHER_SUBSTITUTE_QUALIFIERS = ['de dinde', 'de boeuf', 'de veau', 'de volaille', 'de poulet', "d'agneau", 'vegetal', 'vegetale', 'vegan'];

const MEAT_MARKERS = [
  'boeuf', 'bœuf', 'veau', 'agneau', 'poulet', 'dinde', 'canard', 'volaille', 'viande', 'steak',
  'merguez', 'saucisse', 'kefta', 'pastrami', 'escalope', 'haché', 'côte', 'gigot', 'pintade',
];

const FISH_MARKERS = [
  'poisson', 'saumon', 'cabillaud', 'thon', 'dorade', 'daurade', 'bar', 'truite', 'sardine',
  'maquereau', 'colin', 'merlu', 'sole', 'hareng', 'églefin', 'tilapia', 'loup',
];

export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/œ/g, 'oe')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .trim();
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Whole-word (or whole-phrase) match, tolerating a plural s/x on the last word. */
function containsTerm(text: string, term: string): boolean {
  const t = normalize(term);
  if (!t) return false;
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(t)}[sx]?(?=$|[^a-z0-9])`);
  return re.test(normalize(text));
}

function isPlantBased(text: string): boolean {
  return PLANT_QUALIFIERS.some((q) => normalize(text).includes(normalize(q)));
}

/** Like containsTerm, but "lardons de dinde" (term directly followed by a kosher qualifier) doesn't count. */
function containsForbidden(text: string, term: string): boolean {
  const t = normalize(term);
  const qualifiers = KOSHER_SUBSTITUTE_QUALIFIERS.map((q) => escapeRegex(normalize(q))).join('|');
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(t)}[sx]?(?=$|[^a-z0-9])(?! +(?:${qualifiers}))`);
  return re.test(normalize(text));
}

function hasDairy(texts: string[]): boolean {
  return texts.some((t) => !isPlantBased(t) && DAIRY_MARKERS.some((m) => containsTerm(t, m)));
}

function hasAny(texts: string[], markers: string[]): boolean {
  return texts.some((t) => markers.some((m) => containsTerm(t, m)));
}

export function checkKosher(
  d: DishFacts,
  rules: KosherRules,
): { ok: true } | { ok: false; violations: KosherViolation[] } {
  const violations: KosherViolation[] = [];
  const texts = [d.name, ...d.ingredients];

  for (const ingredient of rules.forbiddenIngredients) {
    if (texts.some((t) => containsForbidden(t, ingredient))) {
      violations.push({ kind: 'forbidden_ingredient', ingredient });
    }
  }

  const meat = d.kosherCategory === 'meat' || hasAny(texts, MEAT_MARKERS);
  const dairy = d.kosherCategory === 'dairy' || hasDairy(texts);
  if (meat && dairy) violations.push({ kind: 'meat_dairy_mix' });

  if (rules.forbidFishWithMeat && meat && (d.tags.includes('fish') || hasAny(texts, FISH_MARKERS))) {
    violations.push({ kind: 'fish_meat_mix' });
  }

  return violations.length === 0 ? { ok: true } : { ok: false, violations };
}

/**
 * Whether a dish category suits a slot. Every slot accepts any kosher category: Shabbat dinner is a
 * festive meal (checked by tag in the planner), and the family often has salmon on Friday nights.
 */
export function mealCompatible(_dishCategory: KosherCategory, _slotKind: SlotKind): boolean {
  return true;
}

export function describeViolation(v: KosherViolation): string {
  switch (v.kind) {
    case 'forbidden_ingredient':
      return `Contient un ingrédient non casher : ${v.ingredient}`;
    case 'meat_dairy_mix':
      return 'Mélange viande et produit laitier';
    case 'fish_meat_mix':
      return 'Mélange poisson et viande';
  }
}
