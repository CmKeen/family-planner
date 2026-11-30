import Link from 'next/link';
import { formatDeadline } from '@/domain/format';

/** The big "Vote" bar, always within thumb reach (mockup option 1). */
export function VoteBar({
  deadlineAt,
  remaining,
  href,
  title = 'Semaine prochaine',
}: {
  deadlineAt: Date;
  remaining: number;
  href: string;
  title?: string;
}) {
  const done = remaining === 0;
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-3 rounded-[22px] bg-cream px-4 py-3.5 text-ink shadow-[0_8px_24px_rgba(0,0,0,.35)] transition active:scale-[.98]"
    >
      <div className="min-w-0">
        <div className="font-display flex items-center gap-2 text-[17px] font-semibold">
          {!done && (
            <span data-pulse className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FF5A3C] opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#FF5A3C]" />
            </span>
          )}
          {title}
        </div>
        <div className="text-[13px] text-ink-soft">
          {done ? 'Tout est bon ✅' : `Encore ${remaining} repas à voir · avant ${formatDeadline(deadlineAt)}`}
        </div>
      </div>
      <span className="shrink-0 rounded-[14px] bg-terracotta px-4 py-2.5 text-[15px] font-extrabold text-white">
        {done ? 'Revoir' : 'Voter'}
      </span>
    </Link>
  );
}
