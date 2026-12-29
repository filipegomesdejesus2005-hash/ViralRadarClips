import { NextRequest, NextResponse } from 'next/server';
import { getProviderAdapter } from '@/lib/integrations/providers';
import {
  clearOAuthStateCookie,
  getAppBaseUrl,
  getAuthenticatedUser,
  readAndVerifyOAuthStateCookie,
  restoreBrowserSessionCookieIfWebUser
} from '@/lib/integrations/session';
import { getSocialIntegrationsStore } from '@/lib/integrations/store';
import { clearTikTokAnalyticsCache } from '@/lib/integrations/tiktokAnalytics';
import { isSocialProvider, type SocialProvider } from '@/lib/integrations/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function formatFriendlyOAuthError(provider: SocialProvider, rawError: string, rawDesc?: string | null): string {
  const combined = `${rawError} ${rawDesc || ''}`.trim();
  const lower = combined.toLowerCase();

  if (provider === 'tiktok') {
    if (lower.includes('non_sandbox_target')) {
      return 'O app do TikTok está em modo Sandbox (chave sbaw...) e esta conta ainda não foi adicionada em "Target Users" no painel TikTok for Developers — adicione sua conta lá ou troque para a Client Key de Produção (aw...).';
    }
    if (lower.includes('redirect_uri')) {
      return 'A Redirect URI não coincide com o painel TikTok for Developers. Verifique se https://viralradarclips.vercel.app/api/auth/tiktok/callback está cadastrada em Login Kit.';
    }
    if (lower.includes('client_key') || lower.includes('invalid_client')) {
      return 'TIKTOK_CLIENT_KEY ou TIKTOK_CLIENT_SECRET inválidos. Confira se as chaves na Vercel pertencem ao mesmo ambiente (Sandbox ou Produção) no TikTok for Developers.';
    }
    if (lower.includes('access_denied') || lower.includes('auth_ denied')) {
      return 'Autorização cancelada no TikTok. Clique em "Conectar TikTok" e aprove as permissões para continuar.';
    }
    if (lower.includes('scope') || lower.includes('invalid_scope')) {
      return 'As permissões de Analytics (user.info.stats e video.list) ainda não estão ativas no seu app no TikTok for Developers. Adicione o produto "Display API" e habilite esses scopes no painel da TikTok.';
    }
  }

  return rawDesc || rawError;
}

function resolveSafeReturnPath(rawReturnTo?: string | null): string {
  if (rawReturnTo && rawReturnTo.startsWith('/') && !rawReturnTo.startsWith('//')) {
    return rawReturnTo;
  }
  return '/integracoes';
}

export async function handleSocialOAuthCallback(
  req: NextRequest,
  provider: string
): Promise<NextResponse> {
  const baseUrl = getAppBaseUrl(req);
  const statePayload = isSocialProvider(provider)
    ? readAndVerifyOAuthStateCookie(req, provider)
    : null;
  const returnPath = resolveSafeReturnPath(statePayload?.returnTo);

  const redirectWithError = (message: string) => {
    const sep = returnPath.includes('?') ? '&' : '?';
    const res = NextResponse.redirect(
      `${baseUrl}${returnPath}${sep}integration_error=${encodeURIComponent(message)}`
    );
    if (isSocialProvider(provider)) {
      clearOAuthStateCookie(res, provider, req);
    }
    return res;
  };

  if (!isSocialProvider(provider)) {
    return redirectWithError('Provedor OAuth inválido.');
  }

  const searchParams = req.nextUrl.searchParams;
  const oauthError = searchParams.get('error') || searchParams.get('err_code');
  if (oauthError) {
    const desc = searchParams.get('error_description') || searchParams.get('err_msg');
    const lowerErr = `${oauthError} ${desc || ''}`.toLowerCase();
    // Se a conexão veio de /integracoes (para publicação) e o app no TikTok ainda não tiver Display API ativa, faz fallback automático para scopes básicos sem quebrar login/postagem
    if (
      provider === 'tiktok' &&
      !returnPath.startsWith('/analytics') &&
      (lowerErr.includes('invalid_scope') || lowerErr.includes('scope_not_authorized')) &&
      !returnPath.includes('basic_fallback=1')
    ) {
      const fbSep = returnPath.includes('?') ? '&' : '?';
      const fallbackReturn = `${returnPath}${fbSep}basic_fallback=1`;
      const res = NextResponse.redirect(
        `${baseUrl}/api/integrations/tiktok/connect?scopes=basic&returnTo=${encodeURIComponent(fallbackReturn)}`
      );
      clearOAuthStateCookie(res, 'tiktok', req);
      return res;
    }
    const friendly = formatFriendlyOAuthError(provider, oauthError, desc);
    return redirectWithError(`Não foi possível conectar ${provider === 'tiktok' ? 'TikTok' : provider}: ${friendly}`);
  }

  const code = searchParams.get('code');
  const returnedState = searchParams.get('state');
  if (!code || !returnedState) {
    return redirectWithError('Parâmetros OAuth ausentes no callback.');
  }

  if (!statePayload || statePayload.state !== returnedState) {
    return redirectWithError('Falha de validação CSRF (state inválido ou expirado). Tente conectar novamente.');
  }

  const currentUser = getAuthenticatedUser(req);
  const targetUserId = currentUser?.userId || statePayload.userId;
  if (!targetUserId) {
    return redirectWithError('Sessão do usuário expirada durante o login OAuth. Faça login novamente.');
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
    await store.hydrateUser(req, targetUserId);

    await store.upsertAccountPersisted({
      userId: targetUserId,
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

    if (provider === 'tiktok') {
      clearTikTokAnalyticsCache(targetUserId);
    }

    const sep = returnPath.includes('?') ? '&' : '?';
    const res = NextResponse.redirect(
      `${baseUrl}${returnPath}${sep}connected=${encodeURIComponent(provider)}`
    );
    if (!currentUser) {
      restoreBrowserSessionCookieIfWebUser(res, targetUserId, req);
    }
    clearOAuthStateCookie(res, provider, req);
    store.syncAccountsToResponseCookie(res, targetUserId);
    return res;
  } catch (err) {
    const rawMsg =
      err instanceof Error
        ? err.message
        : `Erro inesperado ao finalizar conexão com ${adapter.label}.`;
    return redirectWithError(formatFriendlyOAuthError(provider, rawMsg));
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  return handleSocialOAuthCallback(req, provider);
}
