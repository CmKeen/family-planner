'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { choosePhotoAction, searchPhotosAction } from '@/actions/catalogue';
import { BottomSheet } from '@/components/ui/BottomSheet';
import type { PhotoResult } from '@/services/photos';

/** "Chercher une autre photo": search Unsplash and pick one for a dish. */
export function PhotoPicker({ dishId, initialQuery }: { dishId: string; initialQuery: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<PhotoResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const search = (q: string, p: number) =>
    start(async () => {
      setError(null);
      setResults(await searchPhotosAction(q, p));
      setPage(p);
    });

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          if (!results) search(query, 1);
        }}
        className="rounded-xl bg-cream-deep px-3 py-1.5 font-bold"
      >
        🔎 Chercher une autre photo
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Choisir une photo">
        <form
          className="mb-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            search(query, 1);
          }}
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={80}
            className="min-w-0 flex-1 rounded-xl bg-white px-3 py-2 text-[14px] outline-none focus:ring-2 focus:ring-terracotta"
          />
          <button disabled={pending} className="rounded-xl bg-ink px-3 py-2 text-[14px] font-bold text-cream disabled:opacity-60">
            Chercher
          </button>
        </form>
        {pending && <p className="py-6 text-center text-ink-soft">Recherche… 📷</p>}
        {!pending && results?.length === 0 && (
          <p className="py-6 text-center text-[14px] text-ink-soft">Pas de résultat, essaie d’autres mots (en anglais, c’est souvent mieux)</p>
        )}
        {!pending && results && results.length > 0 && (
          <>
            <div className="grid grid-cols-3 gap-1.5">
              {results.map((r) => (
                <div key={r.url} className="overflow-hidden rounded-xl bg-white">
                  <button
                    type="button"
                    aria-label={`Choisir la photo de ${r.author}`}
                    onClick={() =>
                      start(async () => {
                        const res = await choosePhotoAction(dishId, r);
                        if (!res.ok) return setError(res.error);
                        setOpen(false);
                        router.refresh();
                      })
                    }
                    className="block aspect-[3/4] w-full"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.thumbUrl} alt="" className="h-full w-full object-cover" />
                  </button>
                  <a href={r.authorUrl} target="_blank" rel="noreferrer" className="block truncate px-1.5 py-1 text-[10px] text-ink-soft">
                    par {r.author}
                  </a>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => search(query, page + 1)}
              className="mt-3 w-full rounded-xl bg-cream-deep py-2 text-[14px] font-bold"
            >
              Plus de photos
            </button>
          </>
        )}
        {error && <p className="mt-2 text-terracotta">{error}</p>}
      </BottomSheet>
    </>
  );
}
