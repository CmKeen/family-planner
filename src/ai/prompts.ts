import type { KosherRules } from '@/domain/kosher';
import { pinsFor, type CatalogDish, type PlanGuidance, type PlanInput } from '@/domain/planner';
import { DISH_TAGS } from '@/domain/types';

const KOSHER_RULES = (rules: KosherRules) => `RÈGLES CASHER (absolues, jamais d'exception) :
- Ingrédients interdits : ${rules.forbiddenIngredients.join(', ')}.
- Seuls les poissons à nageoires ET écailles sont permis.
- Jamais de viande (la volaille compte comme viande) et de produit laitier dans le même plat.
- Le poisson est parvé : il se marie sans aucun problème avec les produits laitiers (un gratin de saumon à la crème et au fromage est un plat "dairy", parfaitement casher).
${rules.forbidFishWithMeat ? '- Jamais de poisson et de viande dans le même plat.\n' : ''}- Chaque plat est classé : "meat" (viande/volaille), "dairy" (laitier) ou "parve" (ni l'un ni l'autre).`;

const SLOT_KINDS = `TYPES DE REPAS :
- "shabbat" : dîner du vendredi soir, repas de fête un peu plus soigné (plat taggé "festive") : viande, poisson (la famille mange très souvent du saumon le vendredi soir) ou autre.
- "keeps_warm" : déjeuner du samedi, aucune cuisson le samedi : le plat doit rester bon des heures sur une plaque chauffante (tag "keeps_warm" : ragoûts, tfina/cholent, viandes braisées, riz, kugels…).
- "simple" : dîner du samedi, froid/préparé la veille ou très rapide.
- "quick" : soir chargé, plat rapide (≤ 30 min ou tag "quick").
- "normal" : repas ordinaire.
- Le vendredi la mère cuisine le dîner de Shabbat ET le déjeuner du samedi : garde ce duo raisonnable (un élaboré, un simple).`;

function compactCatalog(catalog: CatalogDish[], memberNames: Record<string, string>) {
  return catalog.map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status,
    category: c.kosherCategory,
    tags: c.tags,
    prep: c.prepMinutes,
    lastEaten: c.lastEatenOn,
    opinions: Object.fromEntries(Object.entries(c.opinions).map(([m, o]) => [memberNames[m] ?? m, o])),
  }));
}

const DAY_FR: Record<string, string> = { mon: 'lundi', tue: 'mardi', wed: 'mercredi', thu: 'jeudi', fri: 'vendredi', sat: 'samedi', sun: 'dimanche' };
const SLOT_WORD: Record<string, string> = { lunch: 'midi', dinner: 'soir' };

const GUIDANCE_RULES = `CONSIGNES, ENVIES ET HABITUDES :
- "consignes" : demandes des parents (et habitudes de la famille, par jour). À respecter.
- "envies" : souhaits des enfants. À placer si possible, sans obligation.
- "platsImposes" : ces repas sont déjà fixés, mets exactement ce "dishId".
- Les règles casher et Shabbat passent toujours avant une consigne.`;

function guidanceJson(input: PlanInput) {
  const g: PlanGuidance | undefined = input.guidance;
  if (!g) return {};
  // Only the pins the code will enforce: a dropped pin (archived dish…) must not reach the AI.
  const pins = pinsFor(input.slots, g.habits, input.catalog);
  return {
    consignes: [
      ...g.notes.filter((n) => n.role === 'boss').map((n) => ({ de: n.author, texte: n.text })),
      ...g.habits.filter((h) => h.text).map((h) => ({ habitude: `${DAY_FR[h.weekday]} ${SLOT_WORD[h.slot]}`, texte: h.text })),
    ],
    envies: g.notes.filter((n) => n.role === 'member').map((n) => ({ de: n.author, texte: n.text })),
    platsImposes: [...pins].map(([key, dishId]) => {
      const [date, slot] = key.split('|');
      return { date, slot, dishId };
    }),
  };
}

export function planPrompts(input: PlanInput, memberNames: Record<string, string> = {}) {
  const system = `Tu es le planificateur de repas d'une famille juive belge de 4 personnes (2 parents, 2 ados de 13 et 15 ans) qui mange casher.
Ton but : un menu de la semaine que tout le monde aura envie de manger, varié, qui soulage la mère qui cuisine.

${SLOT_KINDS}

RÈGLES :
- Utilise UNIQUEMENT des "id" du catalogue fourni. N'invente jamais de plat.
- Un plat au plus une fois dans la semaine.
- Évite les plats mangés ces ${input.settings.varietyWeeks} dernières semaines ("lastEaten"), sauf s'il n'y a pas d'autre choix.
- Tiens compte des avis des personnes présentes à chaque repas (love > like > rien > dislike). Un plat que tous les présents n'aiment pas est interdit.
- Exactement ${input.settings.discoveriesPerWeek} plat(s) "discovery" maximum, uniquement sur des repas "normal".
- Si aucun plat ne convient à un repas, mets "dishId": null et explique en français dans "emptyReason".

${GUIDANCE_RULES}

Réponds UNIQUEMENT en JSON : {"meals":[{"date":"YYYY-MM-DD","slot":"lunch"|"dinner","dishId":"<id>"|null,"emptyReason"?:"..."}]} avec une entrée par repas demandé.`;

  const user = JSON.stringify({
    repas: input.slots.map((s) => ({
      date: s.date,
      jour: s.weekday,
      slot: s.slot,
      type: s.kind,
      presents: s.presentMemberIds.map((m) => memberNames[m] ?? m),
    })),
    catalogue: compactCatalog(input.catalog, memberNames),
    ...guidanceJson(input),
  });
  return { system, user };
}

export function enrichPrompts(name: string, rules: KosherRules, sourceText?: string) {
  const system = `Tu aides une famille belge qui mange casher à remplir son catalogue de plats.
On te donne le nom d'un plat (et parfois le texte d'une recette). Décris-le en français.

${KOSHER_RULES(rules)}

La famille cuisine casher elle-même : la plupart des plats qu'elle donne sont déjà casher. Décris-les tels quels.
N'adapte QUE si le plat contient un ingrédient interdit ou mélange viande (ou volaille) et produit laitier. Dans ce cas seulement : substitutions courantes (crème → crème végétale dans un plat de viande, lardons → dinde fumée, crevettes → poisson casher…), "adaptation.changed": true, et "adaptation.note" = la liste courte des substitutions, max 12 mots (ex. « lardons → dinde fumée »). Sinon "adaptation": {"changed": false, "note": null}.
Si une adaptation raisonnable est impossible, remplis "rejected": {"reason": "..."}.

"description" : UNE phrase appétissante qui décrit le plat lui-même (goût, texture, ce qu'il y a dedans). Jamais de commentaire sur la cacherout, les règles ou ce que tu as fait.
"photoQuery" : 2 à 5 mots EN ANGLAIS décrivant le plat pour chercher une photo (ex. "salmon cauliflower gratin").

Tags possibles (uniquement ceux-ci) : ${DISH_TAGS.join(', ')}.
- "festive" : digne d'un dîner de Shabbat (viande ou poisson, ex. saumon à la marocaine). "keeps_warm" : reste bon des heures sur une plaque chauffante. "quick" : ≤ 30 min.

Réponds UNIQUEMENT en JSON : {"name","description","ingredients" (principaux, en français),"kosherCategory":"meat"|"dairy"|"parve","tags":[],"prepMinutes":nombre,"adaptation":{"changed":bool,"note":string|null},"rejected":null|{"reason":string},"photoQuery":"..."}`;
  const user = sourceText ? `Plat : ${name}\n\nRecette source :\n${sourceText.slice(0, 6000)}` : `Plat : ${name}`;
  return { system, user };
}

export function alternativePrompts(
  input: PlanInput & { date: string; slot: string; excludeDishIds: string[]; reasons: string[] },
  memberNames: Record<string, string> = {},
) {
  const target = input.slots.find((s) => s.date === input.date && s.slot === input.slot);
  const system = `Tu es le planificateur de repas d'une famille qui mange casher. Un repas du menu ne plaît pas : propose UN autre plat du catalogue.

${SLOT_KINDS}

- Utilise uniquement un "id" du catalogue, jamais un id de la liste "exclus".
- Tiens compte des raisons données, de l'"habitude" de ce repas s'il y en a une, et des avis des présents.
Réponds UNIQUEMENT en JSON : {"dishId":"<id>"|null,"reason":"<une phrase courte en français pour la mère, ex. « Plus léger, et Léo adore »>"}`;
  const user = JSON.stringify({
    repas: target && {
      date: target.date,
      slot: target.slot,
      type: target.kind,
      presents: target.presentMemberIds.map((m) => memberNames[m] ?? m),
    },
    raisons: input.reasons,
    habitude: target ? input.guidance?.habits.find((h) => h.weekday === target.weekday && h.slot === target.slot && h.text)?.text : undefined,
    exclus: input.excludeDishIds,
    catalogue: compactCatalog(input.catalog, memberNames),
  });
  return { system, user };
}

export function discoveryPrompts(catalog: CatalogDish[], count: number, rules: KosherRules) {
  const system = `Tu proposes des nouveautés à une famille belge (2 parents, 2 ados de 13 et 15 ans) qui mange casher et tourne en rond avec ses plats habituels.
Propose ${count} plat(s) nouveau(x), faisables en semaine avec des produits de supermarché (la viande vient d'un boucher casher), inspirés de ce qu'ils aiment déjà mais qui changent vraiment (cuisines du monde, recettes tendance type HelloFresh).
N'en propose aucun qui ressemble à un plat déjà au catalogue.

${KOSHER_RULES(rules)}

Tags possibles : ${DISH_TAGS.join(', ')}.
Chaque "description" décrit le plat en une phrase appétissante, sans parler de cacherout. "photoQuery" : 2 à 5 mots en anglais pour chercher une photo.
Réponds UNIQUEMENT en JSON : {"dishes":[{"name","description","ingredients","kosherCategory","tags","prepMinutes","adaptation":{"changed":false,"note":null},"rejected":null,"photoQuery":"..."}]}`;
  const user = JSON.stringify({
    catalogue: catalog.map((c) => ({ name: c.name, aime: Object.values(c.opinions).filter((o) => o === 'love').length })),
  });
  return { system, user };
}
