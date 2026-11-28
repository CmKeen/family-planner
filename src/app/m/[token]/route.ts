import { cookies } from 'next/headers';
import { getDb } from '@/db/client';
import { COOKIE_MAX_AGE, COOKIE_NAME, memberFromToken } from '@/services/identity';

const INVALID_PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lien invalide</title></head>
<body style="font-family:system-ui;background:#F6EFE4;color:#2B211A;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center">
<div><h1 style="font-family:Georgia,serif">Oups, ce lien ne marche pas</h1><p>Lien invalide, demande un nouveau lien à papa ou maman.</p></div></body></html>`;

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const member = await memberFromToken(getDb(), token);
  if (!member) {
    return new Response(INVALID_PAGE, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: COOKIE_MAX_AGE,
    path: '/',
  });
  return Response.redirect(new URL('/', request.url), 303);
}
