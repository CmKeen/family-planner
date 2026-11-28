export type BadgeKind = 'classique' | 'decouverte' | 'shabbat' | 'chaud' | 'rapide' | 'simple' | 'modifie' | 'temps';

const LABELS: Record<BadgeKind, string> = {
  classique: '❤️ Un classique',
  decouverte: '✨ Découverte',
  shabbat: '🕯️ Shabbat',
  chaud: '♨️ Garde au chaud',
  rapide: '⚡ Rapide',
  simple: '🥗 Simple',
  modifie: '🔁 Modifié',
  temps: '',
};

export function Badge({ kind, children, tone = 'dark' }: { kind: BadgeKind; children?: React.ReactNode; tone?: 'dark' | 'light' }) {
  const style = tone === 'dark' ? 'bg-white/18 text-white' : 'bg-cream-deep text-ink';
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold ${style}`}>
      {children ?? LABELS[kind]}
    </span>
  );
}

export function kindBadge(kind: 'normal' | 'quick' | 'shabbat' | 'keeps_warm' | 'simple'): BadgeKind | null {
  return ({ shabbat: 'shabbat', keeps_warm: 'chaud', quick: 'rapide', simple: 'simple', normal: null } as const)[kind];
}
