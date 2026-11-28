/** Test and demo data: a family of four and a small kosher catalogue. Not used by the app at runtime. */
import type { Db } from '@/db/client';
import { dishes, type Dish, type Member, type NewDish } from '@/db/schema';
import type { KosherCategory } from '@/domain/types';
import { createMember } from './identity';

export interface Family {
  mum: Member;
  dad: Member;
  kid1: Member;
  kid2: Member;
  tokens: Record<'mum' | 'dad' | 'kid1' | 'kid2', string>;
}

export async function seedFamily(db: Db): Promise<Family> {
  const mum = await createMember(db, { name: 'Maman', role: 'boss', color: '#B5562F' });
  const dad = await createMember(db, { name: 'Papa', role: 'boss', color: '#3E6B48' });
  const kid1 = await createMember(db, { name: 'Léo', role: 'member', color: '#C9A227' });
  const kid2 = await createMember(db, { name: 'Emma', role: 'member', color: '#4A6FA5' });
  return {
    mum: mum.member,
    dad: dad.member,
    kid1: kid1.member,
    kid2: kid2.member,
    tokens: { mum: mum.token, dad: dad.token, kid1: kid1.token, kid2: kid2.token },
  };
}

type Spec = [name: string, category: KosherCategory, tags: string[], prep: number, status?: 'classic' | 'discovery'];

export const DEMO_DISHES: Spec[] = [
  ['Poulet rôti aux herbes', 'meat', ['festive'], 90],
  ['Rôti de veau aux champignons', 'meat', ['festive'], 120],
  ['Tfina', 'meat', ['keeps_warm', 'winter'], 40],
  ['Boeuf braisé aux carottes', 'meat', ['keeps_warm', 'comfort'], 70],
  ['Omelette aux fines herbes', 'dairy', ['quick', 'vegetarian'], 15],
  ['Salade niçoise au thon', 'parve', ['light', 'quick', 'fish'], 15],
  ['Tacos au boeuf', 'meat', [], 35],
  ['Lasagnes aux légumes', 'dairy', ['comfort', 'vegetarian'], 60],
  ['Curry de poulet coco', 'meat', [], 40],
  ['Pâtes au pesto', 'dairy', ['quick', 'vegetarian'], 20],
  ['Quiche aux poireaux', 'dairy', ['vegetarian'], 50],
  ['Saumon au four et riz', 'parve', ['fish'], 30],
  ['Couscous', 'meat', ['comfort'], 90],
  ['Soupe de légumes', 'parve', ['light', 'winter'], 40],
  ['Croque-monsieur au fromage', 'dairy', ['quick'], 20],
  ['Bibimbap au boeuf', 'meat', [], 45, 'discovery'],
  ['Shakshuka', 'parve', ['vegetarian'], 30, 'discovery'],
  ['Poke bowl saumon', 'parve', ['fish'], 30, 'discovery'],
];

export async function seedCatalog(db: Db, specs: Spec[] = DEMO_DISHES): Promise<Dish[]> {
  const rows: NewDish[] = specs.map(([name, kosherCategory, tags, prepMinutes, status = 'classic']) => ({
    name,
    description: '',
    kosherCategory,
    tags,
    prepMinutes,
    status,
    source: 'manual',
  }));
  return db.insert(dishes).values(rows).returning();
}
