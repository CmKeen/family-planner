'use client';

import { useRef, useState, useTransition } from 'react';
import { commentAction, suggestAction } from '@/actions/week';

export function CommentForm({ mealId }: { mealId: string }) {
  const [text, setText] = useState('');
  const [pending, start] = useTransition();
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        start(async () => {
          await commentAction(mealId, text);
          setText('');
        });
      }}
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Un avis, une remarque…"
        className="min-w-0 flex-1 rounded-2xl border border-ink/10 bg-white px-4 py-3 text-[15px] outline-none focus:border-terracotta"
      />
      <button disabled={pending} className="rounded-2xl bg-ink px-4 font-bold text-cream disabled:opacity-50">
        Envoyer
      </button>
    </form>
  );
}

export function SuggestForm({ mealId, dishNames }: { mealId: string; dishNames: string[] }) {
  const [text, setText] = useState('');
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const listId = useRef(`dishes-${mealId}`).current;
  return (
    <form
      id="proposer"
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        start(async () => {
          await suggestAction(mealId, text);
          setText('');
          setDone(true);
        });
      }}
    >
      <label className="block text-[13px] font-bold uppercase tracking-[.1em] text-ink-soft">Proposer autre chose</label>
      <div className="flex gap-2">
        <input
          list={listId}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setDone(false);
          }}
          placeholder="Ex. des lasagnes !"
          className="min-w-0 flex-1 rounded-2xl border border-ink/10 bg-white px-4 py-3 text-[15px] outline-none focus:border-terracotta"
        />
        <datalist id={listId}>
          {dishNames.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <button disabled={pending} className="rounded-2xl bg-terracotta px-4 font-bold text-white disabled:opacity-50">
          {pending ? '…' : 'Proposer'}
        </button>
      </div>
      {done && <p className="text-[13px] text-[#3E6B48]">C’est noté ! Les parents verront ta proposition.</p>}
    </form>
  );
}
