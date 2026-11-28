'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/', label: "Aujourd'hui", icon: '🍽️' },
  { href: '/semaine', label: 'Semaine', icon: '🗓️' },
  { href: '/catalogue', label: 'Plats', icon: '📖' },
  { href: '/absences', label: 'Absences', icon: '🚪' },
];

export function BottomNav({ isBoss }: { isBoss: boolean }) {
  const path = usePathname();
  const tabs = isBoss ? [...TABS, { href: '/chef', label: 'Chef', icon: '👩‍🍳' }] : [...TABS, { href: '/moi', label: 'Moi', icon: '🙂' }];
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[520px] border-t border-ink/10 bg-cream/92 backdrop-blur-xl"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <ul className="flex">
        {tabs.map((t) => {
          const active = t.href === '/' ? path === '/' : path.startsWith(t.href);
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold transition ${active ? 'text-terracotta' : 'text-ink-soft'}`}
              >
                <span className={`text-[22px] transition ${active ? 'scale-110' : 'opacity-70 grayscale-[40%]'}`}>{t.icon}</span>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
