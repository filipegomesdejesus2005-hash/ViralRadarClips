import { NextRequest, NextResponse } from 'next/server';
import { getProviderAdapter } from '@/lib/integrations/providers';
import {
  clearOAuthStateCookie,
  getAppBaseUrl,
  getAuthenticatedUser,
  readAndVerifyOAuthStateCookie
} from '@/lib/integrations/session';
import { getSocialIntegrationsStore } from '@/lib/integrations/store';
import { isSocialProvider } from '@/lib/integrations/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  const baseUrl = getAppBaseUrl(req);

  const redirectWithError = (message: string) => {
    const res = NextResponse.redirect(
      `${baseUrl}/dashboard?tab=integrations&integration_error=${encodeURIComponent(message)}`
    );
    if (isSocialProvider(provider)) {
      clearOAuthStateCookie(res, provider);
    }
    return res;
  };

  if (!isSocialProvider(provider)) {
    return redirectWithError('Provedor OAuth inválido.');
  }

  const searchParams = req.nextUrl.searchParams;
  const oauthError = searchParams.get('error');
  if (oauthError) {
    const desc = searchParams.get('error_description') || oauthError;
    return redirectWithError(`Autorização cancelada ou recusada: ${desc}`);
  }

  const code = searchParams.get('code');
  const returnedState = searchParams.get('state');
  if (!code || !returnedState) {
    return redirectWithError('Parâmetros OAuth ausentes no callback.');
  }

  const statePayload = readAndVerifyOAuthStateCookie(req, provider);
  if (!statePayload || statePayload.state !== returnedState) {
    return redirectWithError('Falha de validação CSRF (state inválido ou expirado). Tente conectar novamente.');
  }

  const user = getAuthenticatedUser(req);
  if (!user || user.userId !== statePayload.userId) {
    return redirectWithError('Sessão do usuário expirada ou divergente durante o login OAuth.');
  }

  const adapter = getProviderAdapter(provider);
  const redirectUri = adapter.getRedirectUri(baseUrl);

  try {
    const tokenBundle = await adapter.exchangeCode({
      code,
      codeVerifier: statePayload.codeVerifier,
      redirectUri
    });

    const profile = await adapter.fetchProfile(tokenBundle.accessToken, tokenBundle);
    const store = getSocialIntegrationsStore();
    await store.hydrateUser(req, user.userId);

    await store.upsertAccountPersisted({
      userId: user.userId,
      provider,
      providerAccountId: profile.providerAccountId,
      handle: profile.handle,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      accessToken: tokenBundle.accessToken,
      refreshToken: tokenBundle.refreshToken,
      expiresAt: tokenBundle.expiresAt,
      scopes: tokenBundle.scopes,
      meta: { ...(tokenBundle.meta || {}), ...(profile.meta || {}) }
    });

    const res = NextResponse.redirect(
      `${baseUrl}/dashboard?tab=integrations&connected=${encodeURIComponent(provider)}`
    );
    clearOAuthStateCookie(res, provider);
    store.syncAccountsToResponseCookie(res, user.userId);
    return res;
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : `Erro inesperado ao finalizar conexão com ${adapter.label}.`;
    return redirectWithError(msg);
  }
}
