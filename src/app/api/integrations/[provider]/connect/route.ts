import { NextRequest, NextResponse } from 'next/server';
import { getProviderAdapter } from '@/lib/integrations/providers';
import { TIKTOK_ANALYTICS_SCOPES } from '@/lib/integrations/providers/tiktok';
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

function sanitizeReturnTo(raw: string | null): string {
  if (!raw) return '/integracoes';
  const trimmed = raw.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return '/integracoes';
}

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

  const returnTo = sanitizeReturnTo(req.nextUrl.searchParams.get('returnTo'));
  const scopePreset = req.nextUrl.searchParams.get('scopes');
  const extraScopes =
    provider === 'tiktok'
      ? scopePreset === 'basic'
        ? ['__basic_only__']
        : [...TIKTOK_ANALYTICS_SCOPES]
      : undefined;

  const adapter = getProviderAdapter(provider);
  const cfg = adapter.isConfigured();
  if (!cfg.configured) {
    const msg = encodeURIComponent(
      `Credenciais de ${adapter.label} não configuradas no servidor (${cfg.missingEnvVars.join(', ')}).`
    );
    const sep = returnTo.includes('?') ? '&' : '?';
    return NextResponse.redirect(`${baseUrl}${returnTo}${sep}integration_error=${msg}`);
  }

  const state = generateOAuthState();
  const pkce = adapter.usesPkce ? generatePkcePair() : null;
  const redirectUri = adapter.getRedirectUri(baseUrl);

  const authUrl = adapter.getAuthUrl({
    state,
    codeChallenge: pkce?.codeChallenge,
    redirectUri,
    extraScopes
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
      returnTo,
      iat: Date.now()
    },
    req
  );

  return res;
}
