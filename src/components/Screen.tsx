import { BottomNav } from './BottomNav';

/** Standard cream screen with a title, used by every page except Today. */
export function Screen({
  title,
  subtitle,
  isBoss,
  children,
  action,
}: {
  title: string;
  subtitle?: React.ReactNode;
  isBoss: boolean;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <main className="safe-top pb-nav min-h-screen px-4">
      <header className="mb-5 flex items-end justify-between gap-3 pt-2">
        <div>
          <h1 className="font-display text-[30px] font-bold leading-tight">{title}</h1>
          {subtitle && <div className="mt-0.5 text-[14px] text-ink-soft">{subtitle}</div>}
        </div>
        {action}
      </header>
      {children}
      <BottomNav isBoss={isBoss} />
    </main>
  );
}

export function NoIdentity() {
  return (
    <main className="grid min-h-screen place-items-center bg-cream p-8 text-center">
      <div>
        <div className="text-6xl">🔑</div>
        <h1 className="font-display mt-4 text-3xl font-bold">Ouvre ton lien perso</h1>
        <p className="mt-2 text-ink-soft">
          Chacun a un lien rien qu’à lui. Demande-le à papa ou maman, ouvre-le une fois sur ton téléphone, et c’est
          parti.
        </p>
      </div>
    </main>
  );
}

export function ScreenSkeleton() {
  return (
    <main className="safe-top min-h-screen animate-pulse px-4">
      <div className="mb-6 mt-2 h-9 w-48 rounded-xl bg-ink/10" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="mb-4 h-44 rounded-[26px] bg-ink/8" />
      ))}
    </main>
  );
}

export function Forbidden({ isBoss }: { isBoss: boolean }) {
  return (
    <Screen title="Réservé aux parents" isBoss={isBoss}>
      <p className="text-ink-soft">Cette page sert à papa et maman pour valider le menu.</p>
    </Screen>
  );
}

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-[22px] bg-white p-4 shadow-[0_2px_12px_rgba(43,33,26,.06)] ${className}`}>{children}</div>;
}
