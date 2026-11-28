'use client';

import { useState, useTransition } from 'react';
import { regenerateLinkAction, updateSettingsAction } from '@/actions/boss';
import type { Settings } from '@/domain/settings';
import { WEEKDAYS, type Weekday } from '@/domain/types';

const DAY_FR: Record<Weekday, string> = { mon: 'Lundi', tue: 'Mardi', wed: 'Mercredi', thu: 'Jeudi', fri: 'Vendredi', sat: 'Samedi', sun: 'Dimanche' };

const section = 'rounded-[22px] bg-white p-4 shadow-[0_2px_12px_rgba(43,33,26,.06)] space-y-3';
const label = 'block text-[13px] font-bold uppercase tracking-[.08em] text-ink-soft';
const input = 'rounded-xl bg-cream px-3 py-2 text-[15px]';

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-3 text-[15px]">
      <span>{children}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-[#B5562F]" />
    </label>
  );
}

function DayTime({ value, onChange }: { value: { day: Weekday; time: string }; onChange: (v: { day: Weekday; time: string }) => void }) {
  return (
    <div className="flex gap-2">
      <select value={value.day} onChange={(e) => onChange({ ...value, day: e.target.value as Weekday })} className={input}>
        {WEEKDAYS.map((d) => (
          <option key={d} value={d}>
            {DAY_FR[d]}
          </option>
        ))}
      </select>
      <input type="time" value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} className={input} />
    </div>
  );
}

export function SettingsForm({ initial }: { initial: Settings }) {
  const [s, setS] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    setS({ ...s, [k]: v });
    setMsg(null);
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateSettingsAction(s);
          setMsg(r.ok ? 'Enregistré ✅' : r.error);
        });
      }}
    >
      <div className={section}>
        <span className={label}>Calendrier</span>
        <div className="space-y-1">
          <div className="text-[15px]">Le menu est proposé le</div>
          <DayTime value={s.draftAt} onChange={(v) => set('draftAt', v)} />
        </div>
        <div className="space-y-1">
          <div className="text-[15px]">Les avis sont possibles jusqu’au</div>
          <DayTime value={s.deadlineAt} onChange={(v) => set('deadlineAt', v)} />
        </div>
        <Toggle checked={s.bossPreview} onChange={(v) => set('bossPreview', v)}>
          Je relis le brouillon avant la famille
        </Toggle>
        <Toggle checked={s.autoLock} onChange={(v) => set('autoLock', v)}>
          Valider tout seul à l’heure limite
        </Toggle>
      </div>

      <div className={section}>
        <span className={label}>Repas à prévoir</span>
        <table className="w-full text-[15px]">
          <thead>
            <tr className="text-[12px] text-ink-soft">
              <th className="text-left font-semibold" />
              <th className="font-semibold">Midi</th>
              <th className="font-semibold">Soir</th>
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS.map((d) => (
              <tr key={d}>
                <td className="py-1">{DAY_FR[d]}</td>
                {(['lunch', 'dinner'] as const).map((slot) => (
                  <td key={slot} className="text-center">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-[#B5562F]"
                      checked={s.plannedSlots[d][slot]}
                      onChange={(e) => set('plannedSlots', { ...s.plannedSlots, [d]: { ...s.plannedSlots[d], [slot]: e.target.checked } })}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <label className="flex items-center justify-between text-[15px]">
          Samedi soir
          <select value={s.saturdayDinner} onChange={(e) => set('saturdayDinner', e.target.value as Settings['saturdayDinner'])} className={input}>
            <option value="simple">Repas simple</option>
            <option value="none">Pas de repas</option>
          </select>
        </label>
      </div>

      <div className={section}>
        <span className={label}>Nouveautés et variété</span>
        <label className="flex items-center justify-between text-[15px]">
          Découvertes par semaine
          <select value={s.discoveriesPerWeek} onChange={(e) => set('discoveriesPerWeek', Number(e.target.value))} className={input}>
            {[0, 1, 2, 3].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center justify-between text-[15px]">
          Pas le même plat avant
          <select value={s.varietyWeeks} onChange={(e) => set('varietyWeeks', Number(e.target.value))} className={input}>
            {[0, 1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n} sem.
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className={section}>
        <span className={label}>Casher</span>
        <Toggle checked={s.forbidFishWithMeat} onChange={(v) => set('forbidFishWithMeat', v)}>
          Jamais de poisson avec de la viande
        </Toggle>
        <div className="space-y-1">
          <div className="text-[15px]">Ingrédients interdits</div>
          <textarea
            rows={4}
            value={s.forbiddenIngredients.join(', ')}
            onChange={(e) => set('forbiddenIngredients', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))}
            className={`${input} w-full text-[13px]`}
          />
        </div>
      </div>

      <div className={section}>
        <span className={label}>Notifications et IA</span>
        <label className="flex items-center justify-between text-[15px]">
          « Ce soir : … » à
          <input type="time" value={s.tonightNotifyTime} onChange={(e) => set('tonightNotifyTime', e.target.value)} className={input} />
        </label>
        <label className="flex items-center justify-between text-[15px]">
          Intelligence artificielle
          <select value={s.aiProvider} onChange={(e) => set('aiProvider', e.target.value as Settings['aiProvider'])} className={input}>
            <option value="deepseek">DeepSeek</option>
            <option value="gemini">Gemini (gratuit)</option>
            <option value="none">Sans IA</option>
          </select>
        </label>
      </div>

      <div className="sticky bottom-24 flex items-center gap-3">
        <button disabled={pending} className="flex-1 rounded-2xl bg-terracotta py-3.5 font-bold text-white shadow-lg disabled:opacity-60">
          {pending ? '…' : 'Enregistrer'}
        </button>
        {msg && <span className="rounded-xl bg-white px-3 py-2 text-[14px] shadow">{msg}</span>}
      </div>
    </form>
  );
}

export function MemberLink({ memberId, name }: { memberId: string; name: string }) {
  const [link, setLink] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2 py-2">
      <div className="flex items-center justify-between">
        <b>{name}</b>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (!window.confirm(`Créer un nouveau lien pour ${name} ? L’ancien ne marchera plus.`)) return;
            start(async () => setLink(await regenerateLinkAction(memberId)));
          }}
          className="rounded-xl bg-cream px-3 py-1.5 text-[13px] font-bold"
        >
          🔑 Nouveau lien
        </button>
      </div>
      {link && (
        <div className="space-y-2 rounded-xl bg-cream p-2 text-[12px]">
          <code className="block break-all">{link}</code>
          <div className="flex gap-2">
            <button type="button" onClick={() => navigator.clipboard.writeText(link)} className="rounded-lg bg-white px-2 py-1 font-bold">
              Copier
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`Ton lien pour le menu de la famille : ${link}`)}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-[#25D366] px-2 py-1 font-bold text-white"
            >
              Envoyer par WhatsApp
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
