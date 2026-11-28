'use client';

import { useEffect, useState } from 'react';

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type State = 'unsupported' | 'idle' | 'enabled' | 'denied' | 'working';

export async function subscribeToPush(): Promise<boolean> {
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = (await (await fetch('/api/push/subscribe')).json()) as { publicKey: string | null };
  if (!publicKey) return false;
  const existing = await reg.pushManager.getSubscription();
  const sub = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sub.toJSON()),
  });
  return res.ok;
}

/**
 * Asks for notification permission on a tap (never on page load), then registers the subscription.
 * Renders nothing once notifications are on.
 */
export function EnablePush({ variant = 'banner' }: { variant?: 'banner' | 'button' }) {
  const [state, setState] = useState<State>('idle');

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setState('unsupported');
      return;
    }
    if (Notification.permission === 'denied') setState('denied');
    else if (Notification.permission === 'granted') {
      // Keep the server in sync (new phone, rotated subscription).
      subscribeToPush().then((ok) => setState(ok ? 'enabled' : 'idle')).catch(() => setState('idle'));
    }
  }, []);

  const enable = async () => {
    setState('working');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return setState(permission === 'denied' ? 'denied' : 'idle');
    setState((await subscribeToPush().catch(() => false)) ? 'enabled' : 'idle');
  };

  if (state === 'unsupported') return null;
  if (state === 'enabled') return variant === 'button' ? <p className="text-sm text-ink-soft">🔔 Notifications activées</p> : null;
  if (state === 'denied') {
    return variant === 'button' ? (
      <p className="text-sm text-ink-soft">Notifications bloquées : autorise-les dans les réglages du téléphone.</p>
    ) : null;
  }

  return (
    <button
      type="button"
      onClick={enable}
      disabled={state === 'working'}
      className={
        variant === 'banner'
          ? 'flex w-full items-center gap-3 rounded-[20px] bg-ink px-4 py-3 text-left text-cream shadow-lg active:scale-[.98]'
          : 'rounded-2xl bg-terracotta px-4 py-3 font-bold text-white active:scale-95'
      }
    >
      <span className="text-2xl">🔔</span>
      <span>
        <b className="block">Active les notifications</b>
        {variant === 'banner' && <span className="text-sm opacity-80">Pour savoir quand le menu est prêt</span>}
      </span>
    </button>
  );
}
