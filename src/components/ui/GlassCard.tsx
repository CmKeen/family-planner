export function GlassCard({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-[26px] border border-white/25 bg-white/16 p-4 text-white shadow-[0_10px_40px_rgba(0,0,0,.25)] backdrop-blur-[18px] ${className}`}
    >
      {children}
    </div>
  );
}
