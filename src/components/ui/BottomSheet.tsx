'use client';

import { useEffect, type ReactNode } from 'react';

/** A sheet that slides up from the bottom, in the app's cream style. Closed by the backdrop or Escape. */
export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <button type="button" aria-label="Fermer" onClick={onClose} className="absolute inset-0 bg-ink/45" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative max-h-[85vh] w-full max-w-[520px] overflow-y-auto rounded-t-[22px] bg-cream px-4 pt-2 text-ink shadow-[0_-8px_24px_rgba(0,0,0,.25)]"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#d8c8b2]" />
        <h2 className="font-display text-[20px] font-bold leading-tight">{title}</h2>
        {subtitle && <p className="mb-1 text-[13px] text-ink-soft">{subtitle}</p>}
        <div className="mt-3">{children}</div>
      </div>
    </div>
  );
}
