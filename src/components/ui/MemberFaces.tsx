type Face = { id: string; name: string; color: string };

function initial(name: string) {
  return name.trim().charAt(0).toUpperCase();
}

/** Who's eating: initials for those present, crossed-out initials and the reason for those away. */
export function MemberFaces({
  present,
  absent,
  tone = 'dark',
}: {
  present: Face[];
  absent: { member: Face; note: string | null }[];
  tone?: 'dark' | 'light';
}) {
  const offBg = tone === 'dark' ? 'bg-white/20 text-white' : 'bg-ink/10 text-ink/60';
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
      {present.map((m) => (
        <span
          key={m.id}
          title={m.name}
          aria-label={`${m.name} présent`}
          className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold text-white ring-2 ring-white/70"
          style={{ backgroundColor: m.color }}
        >
          {initial(m.name)}
        </span>
      ))}
      {absent.map(({ member }) => (
        <span
          key={member.id}
          aria-label={`${member.name} absent`}
          className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold line-through ${offBg}`}
        >
          {initial(member.name)}
        </span>
      ))}
      {absent.length > 0 && (
        <span className="ml-1 opacity-90">
          {absent.map(({ member, note }) => (note ? `${member.name} · ${note}` : `${member.name} absent`)).join(', ')}
        </span>
      )}
    </div>
  );
}
