'use client';

import { useOptimistic, useState, useTransition } from 'react';
import {
  addDishesAction,
  archiveDishAction,
  promoteDishAction,
  reenrichDishAction,
  setOpinionAction,
  suggestDiscoveriesAction,
  updateDishAction,
  type AddDishesResult,
} from '@/actions/catalogue';
import { DISH_TAGS, type KosherCategory, type Opinion } from '@/domain/types';
import { PhotoPicker } from './PhotoPicker';

export function AddDishes({ isBoss, status }: { isBoss: boolean; status: 'classic' | 'discovery' }) {
  // Kids always propose discoveries; parents add to whichever tab they are on.
  const addsClassics = isBoss && status === 'classic';
  const [text, setText] = useState('');
  const [result, setResult] = useState<AddDishesResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        start(async () => {
          setResult(await addDishesAction(text, addsClassics ? 'classic' : 'discovery'));
          setText('');
        });
      }}
    >
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={addsClassics ? 4 : 2}
        placeholder={!addsClassics ? (status === 'discovery' ? 'Un plat à découvrir…' : 'Un plat que tu aimerais goûter…') : 'Colle une liste de plats (un par ligne)\nSpaghetti bolognaise\nTacos\nQuiche lorraine…'}
        className="w-full rounded-2xl border border-ink/10 bg-white px-4 py-3 text-[15px] outline-none focus:border-terracotta"
      />
      <button disabled={pending} className="w-full rounded-2xl bg-ink py-3 font-bold text-cream disabled:opacity-60">
        {pending ? 'Le chef prépare les fiches… ✨' : addsClassics ? 'Ajouter à nos classiques' : status === 'discovery' ? 'Ajouter aux découvertes' : 'Proposer ce plat'}
      </button>
      {result && (
        <div className="rounded-2xl bg-white p-3 text-[14px] shadow-sm">
          {result.added.length > 0 && <p>✅ Ajouté : {result.added.join(', ')}</p>}
          {result.duplicates.length > 0 && <p className="text-ink-soft">Déjà là : {result.duplicates.join(', ')}</p>}
          {result.rejected.map((r) => (
            <p key={r.name} className="text-terracotta">
              ✋ {r.name} : {r.reason}
            </p>
          ))}
        </div>
      )}
    </form>
  );
}

export function SuggestDiscoveries() {
  const [pending, start] = useTransition();
  const [added, setAdded] = useState<string[] | null>(null);
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => setAdded(await suggestDiscoveriesAction(3)))}
        className="w-full rounded-2xl bg-terracotta py-3 font-bold text-white shadow-sm disabled:opacity-60"
      >
        {pending ? 'Recherche d’idées… 🌍' : '✨ Proposer 3 découvertes'}
      </button>
      {added && <p className="mt-2 text-[14px]">{added.length ? `Nouveautés : ${added.join(', ')}` : 'Pas de nouvelle idée pour le moment.'}</p>}
    </div>
  );
}

const OPINIONS: { value: Opinion; icon: string; label: string }[] = [
  { value: 'love', icon: '❤️', label: 'J’adore' },
  { value: 'like', icon: '👍', label: 'Bien' },
  { value: 'dislike', icon: '👎', label: 'Bof' },
];

export function OpinionButtons({ dishId, mine }: { dishId: string; mine: Opinion | null }) {
  const [value, setValue] = useOptimistic(mine);
  const [, start] = useTransition();
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[12px] font-semibold text-ink-soft">Ton goût :</span>
      {OPINIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-label={o.label}
          aria-pressed={value === o.value}
          onClick={() =>
            start(async () => {
              const next = value === o.value ? null : o.value;
              setValue(next);
              await setOpinionAction(dishId, next);
            })
          }
          className={`rounded-xl px-2.5 py-1.5 text-[17px] transition active:scale-90 ${value === o.value ? 'bg-terracotta/15 ring-2 ring-terracotta' : 'bg-cream'}`}
        >
          {o.icon}
        </button>
      ))}
    </div>
  );
}

const TAG_FR: Record<string, string> = {
  quick: 'Rapide',
  vegetarian: 'Végétarien',
  light: 'Léger',
  comfort: 'Réconfortant',
  festive: 'Fête / Shabbat',
  keeps_warm: 'Garde au chaud',
  summer: 'Été',
  winter: 'Hiver',
  fish: 'Poisson',
};

export function BossDishTools({
  dish,
}: {
  dish: {
    id: string;
    name: string;
    description: string;
    recipeUrl: string | null;
    photoUrl: string | null;
    status: string;
    kosherCategory: KosherCategory;
    tags: string[];
    prepMinutes: number;
    ingredients: string[];
    adaptationNote: string | null;
  };
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState(dish.kosherCategory);
  const [tags, setTags] = useState(dish.tags);
  const [prep, setPrep] = useState(dish.prepMinutes);
  const [name, setName] = useState(dish.name);
  const [description, setDescription] = useState(dish.description);
  const [recipeUrl, setRecipeUrl] = useState(dish.recipeUrl ?? '');
  const [photoUrl, setPhotoUrl] = useState(dish.photoUrl ?? '');
  const [saved, setSaved] = useState(false);
  const field = 'w-full rounded-xl bg-cream px-3 py-2 text-[14px] outline-none focus:ring-2 focus:ring-terracotta';
  return (
    <details className="mt-2 text-[14px]">
      <summary className="cursor-pointer text-ink-soft">Modifier</summary>
      <div className="mt-2 space-y-2">
        <label className="block text-[12px] font-semibold text-ink-soft">
          Nom
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={field} />
        </label>
        <label className="block text-[12px] font-semibold text-ink-soft">
          Description
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={400} className={field} />
        </label>
        <label className="block text-[12px] font-semibold text-ink-soft">
          Lien vers la recette
          <input value={recipeUrl} onChange={(e) => setRecipeUrl(e.target.value)} placeholder="https://…" inputMode="url" className={field} />
        </label>
        <label className="block text-[12px] font-semibold text-ink-soft">
          Photo (adresse d’une image)
          <input value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder="https://…" inputMode="url" className={field} />
        </label>
        <PhotoPicker dishId={dish.id} initialQuery={dish.name} />
        {dish.adaptationNote && <p className="text-[12px] text-ink-soft">Adapté : {dish.adaptationNote}</p>}
        <div className="flex items-center gap-2">
          <select value={category} onChange={(e) => setCategory(e.target.value as KosherCategory)} className="rounded-xl bg-cream px-2 py-1.5">
            <option value="meat">🥩 Viande</option>
            <option value="dairy">🧀 Lait</option>
            <option value="parve">🥕 Parvé</option>
          </select>
          <label className="flex items-center gap-1">
            <input type="number" min={5} max={600} value={prep} onChange={(e) => setPrep(Number(e.target.value))} className="w-16 rounded-xl bg-cream px-2 py-1.5" />
            min
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {DISH_TAGS.map((t) => (
            <button
              type="button"
              key={t}
              aria-pressed={tags.includes(t)}
              onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}
              className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${tags.includes(t) ? 'bg-ink text-cream' : 'bg-cream'}`}
            >
              {TAG_FR[t]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await updateDishAction(dish.id, {
                  name,
                  description,
                  recipeUrl,
                  photoUrl,
                  kosherCategory: category,
                  tags,
                  prepMinutes: prep,
                });
                setError(r.ok ? null : r.error);
                setSaved(r.ok);
              })
            }
            className="rounded-xl bg-ink px-3 py-1.5 font-bold text-cream"
          >
            Enregistrer
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await reenrichDishAction(dish.id);
                setError(r.ok ? null : r.error);
              })
            }
            className="rounded-xl bg-cream-deep px-3 py-1.5 font-bold"
          >
            {pending ? '…' : '✨ Refaire la fiche'}
          </button>
          {dish.status === 'discovery' && (
            <button type="button" disabled={pending} onClick={() => start(() => promoteDishAction(dish.id))} className="rounded-xl bg-cream-deep px-3 py-1.5 font-bold">
              ❤️ En faire un classique
            </button>
          )}
          <button type="button" disabled={pending} onClick={() => start(() => archiveDishAction(dish.id))} className="rounded-xl bg-cream-deep px-3 py-1.5 font-bold">
            🗄️ Ne plus proposer
          </button>
        </div>
        {error && <p className="text-terracotta">{error}</p>}
        {saved && !error && <p className="text-[#3E6B48]">Enregistré ✅</p>}
      </div>
    </details>
  );
}
