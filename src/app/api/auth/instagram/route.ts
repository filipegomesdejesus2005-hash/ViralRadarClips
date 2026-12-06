import { NextRequest, NextResponse } from 'next/server';
import {
  buildMetaUnifiedOAuthUrl,
  checkInstagramEnvConfig,
  getInstagramCallbackUri,
  getPublicBaseUrl,
  setInstagramOAuthStateCookie
} from '@/lib/integrations/instagramUnified';
import { generateOAuthState, getAuthenticatedUser } from '@/lib/integrations/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const baseUrl = getPublicBaseUrl(req);
  const cfg = checkInstagramEnvConfig();

  if (!cfg.configured) {
    const message = encodeURIComponent(
      `Credenciais da Meta/Instagram não configuradas no servidor (${cfg.missingEnvVars.join(', ')}).`
    );
    return NextResponse.redirect(
      `${baseUrl}/dashboard?tab=integrations&integration_error=${message}`
    );
  }

  const state = generateOAuthState();
  const redirectUri = getInstagramCallbackUri(req);
  const user = getAuthenticatedUser(req);

  const authUrl = buildMetaUnifiedOAuthUrl({
    redirectUri,
    state
  });

  const res = NextResponse.redirect(authUrl);
  setInstagramOAuthStateCookie(res, {
    state,
    userId: user?.userId || null,
    returnTo: '/dashboard?tab=integrations'
  });

  return res;
}
