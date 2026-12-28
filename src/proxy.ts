import { NextResponse, type NextRequest } from 'next/server';
import { getAuthenticatedUser } from '@/lib/integrations/session';

export function proxy(request: NextRequest) {
  const user = getAuthenticatedUser(request);
  const hasLegacyTwitchCookie = Boolean(request.cookies.get('radar_twitch_sess')?.value);
  const hasLegacyKickCookie = Boolean(request.cookies.get('radar_kick_sess')?.value);

  if (!user && !hasLegacyTwitchCookie && !hasLegacyKickCookie) {
    const loginUrl = new URL('/', request.url);
    return NextResponse.redirect(loginUrl);
  }

  const response = NextResponse.next();
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = {
  matcher: [
    '/dashboard',
    '/dashboard/:path*',
    '/ao-vivo',
    '/ao-vivo/:path*',
    '/clipes',
    '/clipes/:path*',
    '/meus-clipes',
    '/meus-clipes/:path*',
    '/integracoes',
    '/integracoes/:path*',
    '/analytics',
    '/analytics/:path*'
  ]
};
