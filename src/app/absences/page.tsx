import { Suspense } from 'react';
import { and, asc, gte, lte } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { absences, busyEvenings, members } from '@/db/schema';
import { Card, NoIdentity, Screen, ScreenSkeleton } from '@/components/Screen';
import { formatShortDate } from '@/domain/format';
import { addDays, utcToBrusselsDate } from '@/domain/time';
import { getCurrentMember } from '@/services/identity';
import { AbsenceToggle, BusyToggle } from './AbsenceControls';

const DAYS = 14;

export default function AbsencesPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Absences />
    </Suspense>
  );
}

async function Absences() {
  const me = await getCurrentMember();
  if (!me) return <NoIdentity />;
  const db = getDb();
  const today = utcToBrusselsDate(new Date());
  const end = addDays(today, DAYS - 1);
  const [rows, busy, family] = await Promise.all([
    db.select().from(absences).where(and(gte(absences.date, today), lte(absences.date, end))),
    db.select().from(busyEvenings).where(and(gte(busyEvenings.date, today), lte(busyEvenings.date, end))),
    db.select().from(members).orderBy(asc(members.createdAt)),
  ]);
  const dates = Array.from({ length: DAYS }, (_, i) => addDays(today, i));
  const isAway = (date: string, slot: 'lunch' | 'dinner') =>
    rows.some((a) => a.memberId === me.id && a.date === date && (a.slot === slot || a.slot === null));
  const nameOf = (id: string) => family.find((m) => m.id === id)?.name ?? '?';

  return (
    <Screen title="Absences" subtitle="Dis quand tu ne manges pas à la maison : le menu s’adapte" isBoss={me.role === 'boss'}>
      <div className="flex flex-col gap-2.5">
        {dates.map((date) => {
          const others = rows.filter((a) => a.date === date && a.memberId !== me.id);
          return (
            <Card key={date} className="p-3">
              <div className="mb-2 flex items-center justify-between">
                <b>{formatShortDate(date)}</b>
                {others.length > 0 && (
                  <span className="truncate text-[12px] text-ink-soft">
                    {others.map((a) => `${nameOf(a.memberId)}${a.note ? ` (${a.note})` : ''}`).join(', ')} absent
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <AbsenceToggle date={date} slot="lunch" label="Pas là à midi" absent={isAway(date, 'lunch')} />
                <AbsenceToggle date={date} slot="dinner" label="Pas là le soir" absent={isAway(date, 'dinner')} />
                <BusyToggle date={date} busy={busy.some((b) => b.date === date)} />
              </div>
            </Card>
          );
        })}
      </div>
    </Screen>
  );
}
