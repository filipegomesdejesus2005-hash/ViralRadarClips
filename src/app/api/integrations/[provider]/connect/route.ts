import { NextRequest, NextResponse } from 'next/server';
import { getProviderAdapter } from '@/lib/integrations/providers';
import {
  createBrowserSessionUser,
  generateOAuthState,
  generatePkcePair,
  getAppBaseUrl,
  getAuthenticatedUser,
  setOAuthStateCookie
} from '@/lib/integrations/session';
import { isSocialProvider } from '@/lib/integrations/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  if (!isSocialProvider(provider)) {
    return NextResponse.json({ error: 'Provedor inválido.' }, { status: 400 });
  }

  const baseUrl = getAppBaseUrl(req);
  if (provider === 'instagram') {
    return NextResponse.redirect(`${baseUrl}/api/auth/instagram`);
  }

  const adapter = getProviderAdapter(provider);
  const cfg = adapter.isConfigured();
  if (!cfg.configured) {
    const msg = encodeURIComponent(
      `Credenciais de ${adapter.label} não configuradas no servidor (${cfg.missingEnvVars.join(', ')}).`
    );
    return NextResponse.redirect(
      `${baseUrl}/dashboard?tab=integrations&integration_error=${msg}`
    );
  }

  const state = generateOAuthState();
  const pkce = adapter.usesPkce ? generatePkcePair() : null;
  const redirectUri = adapter.getRedirectUri(baseUrl);

  const authUrl = adapter.getAuthUrl({
    state,
    codeChallenge: pkce?.codeChallenge,
    redirectUri
  });

  const res = NextResponse.redirect(authUrl);
  const user = getAuthenticatedUser(req) || createBrowserSessionUser(res, req);

  setOAuthStateCookie(
    res,
    {
      state,
      provider,
      userId: user.userId,
      codeVerifier: pkce?.codeVerifier,
      returnTo: '/dashboard?tab=integrations',
      iat: Date.now()
    },
    req
  );

  return res;
}
