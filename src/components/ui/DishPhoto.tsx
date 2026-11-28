/* eslint-disable @next/next/no-img-element -- remote photos from many hosts; no optimisation needed */

const FALLBACK_GRADIENTS = [
  'from-[#C8673C] via-[#B5562F] to-[#6E2F17]',
  'from-[#D9A25B] via-[#B87A33] to-[#6B4318]',
  'from-[#7E9A6A] via-[#5B7A4A] to-[#2F4426]',
  'from-[#C98A6B] via-[#9C5B43] to-[#4E2A1E]',
];

function hashOf(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** A dish photo, or a warm designed fallback with the dish's initial (never a broken image). */
export function DishPhoto({
  url,
  name,
  className = '',
  variant = 'hero',
}: {
  url: string | null;
  name: string;
  className?: string;
  /** hero: large backgrounds (letter faded in a corner, text sits on top); thumb: small squares. */
  variant?: 'hero' | 'thumb';
}) {
  if (url) {
    return <img src={url} alt={name} className={`h-full w-full object-cover ${className}`} loading="lazy" />;
  }
  const gradient = FALLBACK_GRADIENTS[hashOf(name) % FALLBACK_GRADIENTS.length];
  return (
    <div
      aria-label={name}
      className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br ${gradient} ${className}`}
    >
      <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10" />
      <div className="absolute -bottom-16 -left-8 h-56 w-56 rounded-full bg-black/10" />
      <span
        className={
          variant === 'thumb'
            ? 'font-display relative text-[2.75rem] leading-none text-white/85'
            : 'font-display absolute right-5 top-1 text-[9rem] leading-none text-white/20'
        }
      >
        {name.trim().charAt(0).toUpperCase()}
      </span>
    </div>
  );
}
