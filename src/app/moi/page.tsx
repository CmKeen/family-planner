import { Suspense } from 'react';
import { DEFAULT_NOTIFY_PREFS } from '@/db/schema';
import { EnablePush } from '@/components/EnablePush';
import { Card, NoIdentity, Screen, ScreenSkeleton } from '@/components/Screen';
import { getCurrentMember } from '@/services/identity';
import { NotifyPrefsForm } from './NotifyPrefsForm';

export default function MePage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <Me />
    </Suspense>
  );
}

async function Me() {
  const me = await getCurrentMember();
  if (!me) return <NoIdentity />;
  const isBoss = me.role === 'boss';
  return (
    <Screen title={`Salut ${me.name}`} subtitle={isBoss ? 'Parent · tu peux valider le menu' : 'Membre de la famille'} isBoss={isBoss}>
      <Card className="mb-4 space-y-3">
        <h2 className="text-[13px] font-bold uppercase tracking-[.08em] text-ink-soft">Notifications</h2>
        <EnablePush variant="button" />
        <NotifyPrefsForm prefs={{ ...DEFAULT_NOTIFY_PREFS, ...me.notifyPrefs }} isBoss={isBoss} />
      </Card>
    </Screen>
  );
}
