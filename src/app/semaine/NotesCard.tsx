'use client';

import { useState, useTransition } from 'react';
import { addNoteAction, deleteNoteAction } from '@/actions/guidance';

export type NoteView = { id: string; authorId: string; authorName: string; text: string };

/** "Une envie ou une consigne pour le prochain menu ?": anyone writes, the next draft reads. */
export function NotesCard({ notes, meId, isBoss }: { notes: NoteView[]; meId: string; isBoss: boolean }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className="mt-6 rounded-[22px] bg-white p-4 shadow-[0_2px_12px_rgba(43,33,26,.06)]">
      <h2 className="font-display text-[18px] font-bold leading-tight">Une envie ou une consigne pour le prochain menu ?</h2>
      <p className="mb-3 text-[13px] text-ink-soft">Le menu de la semaine prochaine en tiendra compte.</p>
      {notes.length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {notes.map((n) => (
            <li key={n.id} className="flex items-start justify-between gap-2 rounded-2xl bg-cream px-3 py-2 text-[14px]">
              <span>
                <b>{n.authorName}</b> : {n.text}
              </span>
              {(n.authorId === meId || isBoss) && (
                <button
                  type="button"
                  aria-label="Supprimer la note"
                  disabled={pending}
                  onClick={() => start(() => deleteNoteAction(n.id))}
                  className="shrink-0 px-1 text-ink-soft"
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await addNoteAction(text);
            if (!r.ok) return setError(r.error);
            setError(null);
            setText('');
          });
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          rows={2}
          placeholder="Ex. j’ai du poulet à finir, plus léger mardi soir, des burgers !"
          className="w-full rounded-2xl border border-ink/10 bg-cream px-4 py-3 text-[15px] outline-none focus:border-terracotta"
        />
        <button disabled={pending || !text.trim()} className="w-full rounded-2xl bg-ink py-2.5 font-bold text-cream disabled:opacity-50">
          Ajouter
        </button>
        {error && <p className="text-[14px] text-terracotta">{error}</p>}
      </form>
    </section>
  );
}
